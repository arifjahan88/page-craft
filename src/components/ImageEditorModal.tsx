import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import ReactCrop, {
  type Crop,
  type PercentCrop,
  centerCrop,
  makeAspectCrop,
} from "react-image-crop";
import "react-image-crop/dist/ReactCrop.css";
import {
  X,
  RotateCcw,
  RotateCw,
  FlipHorizontal2,
  FlipVertical2,
  Crop as CropIcon,
  Sliders,
  Sparkles,
  RefreshCw,
  Check,
  Loader2,
} from "lucide-react";
import {
  DEFAULT_IMAGE_EDIT_STATE,
  buildCssFilter,
  isEditStateModified,
  renderOrientedPreviewUrl,
  renderEditedImageBlob,
  type ImageEditState,
  type ImageFilterPreset,
  type NormalizedCrop,
} from "../utils/imageEditor";
import styles from "./ImageEditorModal.module.css";

interface ImageEditorModalProps {
  imageName: string;
  originalFile: Blob;
  initialEditState?: ImageEditState;
  onClose: () => void;
  onApply: (editedBlob: Blob, editState: ImageEditState, isModified: boolean) => void;
}

type AspectOption = {
  label: string;
  value: number | undefined;
};

const ASPECT_OPTIONS: AspectOption[] = [
  { label: "Free", value: undefined },
  { label: "A4", value: 210 / 297 },
  { label: "1:1", value: 1 },
  { label: "4:3", value: 4 / 3 },
  { label: "16:9", value: 16 / 9 },
];

const FILTER_OPTIONS: Array<{ id: ImageFilterPreset; label: string }> = [
  { id: "none", label: "Original" },
  { id: "grayscale", label: "Grayscale" },
  { id: "bw-doc", label: "B&W Doc" },
  { id: "warm", label: "Warm" },
];

function normalizedToPercentCrop(nc: NormalizedCrop | null): PercentCrop | undefined {
  if (!nc) return undefined;
  return {
    unit: "%",
    x: nc.x * 100,
    y: nc.y * 100,
    width: nc.width * 100,
    height: nc.height * 100,
  };
}

function percentToNormalizedCrop(pc: PercentCrop | undefined): NormalizedCrop | null {
  if (!pc || pc.width < 1 || pc.height < 1) return null;
  return {
    x: Math.max(0, Math.min(1, pc.x / 100)),
    y: Math.max(0, Math.min(1, pc.y / 100)),
    width: Math.max(0.01, Math.min(1, pc.width / 100)),
    height: Math.max(0.01, Math.min(1, pc.height / 100)),
  };
}

export function ImageEditorModal({
  imageName,
  originalFile,
  initialEditState,
  onClose,
  onApply,
}: ImageEditorModalProps) {
  const [editState, setEditState] = useState<ImageEditState>(() => ({
    ...(initialEditState ?? DEFAULT_IMAGE_EDIT_STATE),
  }));
  const [aspect, setAspect] = useState<number | undefined>(undefined);
  const [crop, setCrop] = useState<Crop | undefined>(() =>
    normalizedToPercentCrop(initialEditState?.crop ?? null)
  );
  const [percentCrop, setPercentCrop] = useState<PercentCrop | undefined>(() =>
    normalizedToPercentCrop(initialEditState?.crop ?? null)
  );

  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [isApplying, setIsApplying] = useState(false);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const overlayPointerDownRef = useRef(false);

  // Regenerate oriented preview URL whenever rotation/straighten/flip changes
  useEffect(() => {
    let cancelled = false;
    let createdUrl = "";

    renderOrientedPreviewUrl(
      originalFile,
      editState.rotate90,
      editState.straighten,
      editState.flipH,
      editState.flipV
    )
      .then((url) => {
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        createdUrl = url;
        setPreviewUrl(url);
      })
      .catch((err) => {
        console.error("Failed to render oriented preview:", err);
      });

    return () => {
      cancelled = true;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [originalFile, editState.rotate90, editState.straighten, editState.flipH, editState.flipV]);

  // Escape key closes editor modal
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isApplying) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [isApplying, onClose]);

  const cssFilter = useMemo(() => buildCssFilter(editState), [editState]);

  const handleRotateLeft = useCallback(() => {
    setEditState((prev) => ({
      ...prev,
      rotate90: (prev.rotate90 + 270) % 360,
      crop: null,
    }));
    setCrop(undefined);
    setPercentCrop(undefined);
  }, []);

  const handleRotateRight = useCallback(() => {
    setEditState((prev) => ({
      ...prev,
      rotate90: (prev.rotate90 + 90) % 360,
      crop: null,
    }));
    setCrop(undefined);
    setPercentCrop(undefined);
  }, []);

  const handleFlipH = useCallback(() => {
    setEditState((prev) => ({ ...prev, flipH: !prev.flipH }));
  }, []);

  const handleFlipV = useCallback(() => {
    setEditState((prev) => ({ ...prev, flipV: !prev.flipV }));
  }, []);

  const handleSelectAspect = useCallback((nextAspect: number | undefined) => {
    setAspect(nextAspect);
    if (!nextAspect) return;

    const imgEl = imgRef.current;
    if (imgEl && imgEl.width > 0 && imgEl.height > 0) {
      const centered = centerCrop(
        makeAspectCrop({ unit: "%", width: 85 }, nextAspect, imgEl.width, imgEl.height),
        imgEl.width,
        imgEl.height
      );
      setCrop(centered);
      setPercentCrop(centered);
    }
  }, []);

  const handleClearCrop = useCallback(() => {
    setAspect(undefined);
    setCrop(undefined);
    setPercentCrop(undefined);
    setEditState((prev) => ({ ...prev, crop: null }));
  }, []);

  const handleResetAll = useCallback(() => {
    setEditState({ ...DEFAULT_IMAGE_EDIT_STATE });
    setAspect(undefined);
    setCrop(undefined);
    setPercentCrop(undefined);
  }, []);

  const handleApply = useCallback(async () => {
    if (isApplying) return;
    setIsApplying(true);

    try {
      const normalizedCrop = percentToNormalizedCrop(percentCrop);
      const finalState: ImageEditState = {
        ...editState,
        crop: normalizedCrop,
      };
      const modified = isEditStateModified(finalState);

      if (!modified) {
        onApply(originalFile, finalState, false);
        return;
      }

      const { blob } = await renderEditedImageBlob(originalFile, finalState, 0.92);
      onApply(blob, finalState, true);
    } catch (err) {
      console.error("Failed to apply image edits:", err);
    } finally {
      setIsApplying(false);
    }
  }, [isApplying, percentCrop, editState, originalFile, onApply]);

  const hasChanges = isEditStateModified({
    ...editState,
    crop: percentToNormalizedCrop(percentCrop),
  });

  return (
    <div
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="image-editor-title"
      onPointerDown={(e) => {
        overlayPointerDownRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (overlayPointerDownRef.current && e.target === e.currentTarget && !isApplying) {
          onClose();
        }
        overlayPointerDownRef.current = false;
      }}
    >
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        {/* ── Header ── */}
        <div className={styles.header}>
          <div className={styles.headerLeft}>
            <div className={styles.headerIcon}>
              <CropIcon size={17} strokeWidth={2.1} />
            </div>
            <div className={styles.headerText}>
              <h3 id="image-editor-title" className={styles.title}>
                Edit Image
              </h3>
              <span className={styles.subtitle} title={imageName}>
                {imageName}
              </span>
            </div>
          </div>

          <button
            type="button"
            className={styles.closeBtn}
            onClick={onClose}
            disabled={isApplying}
            title="Close (Esc)"
            aria-label="Close image editor"
          >
            <X size={16} strokeWidth={2.2} />
          </button>
        </div>

        {/* ── Main Content: Canvas Stage + Controls Sidebar ── */}
        <div className={styles.content}>
          {/* Left: Interactive Crop Stage */}
          <div className={styles.stage}>
            {previewUrl ? (
              <div className={styles.cropContainer}>
                <ReactCrop
                  crop={crop}
                  onChange={(_, pct) => {
                    setCrop(pct);
                    setPercentCrop(pct);
                  }}
                  onComplete={(_, pct) => {
                    setPercentCrop(pct);
                  }}
                  aspect={aspect}
                  minWidth={24}
                  minHeight={24}
                >
                  <img
                    ref={imgRef}
                    src={previewUrl}
                    alt={imageName}
                    className={styles.stageImg}
                    style={{ filter: cssFilter }}
                    draggable={false}
                  />
                </ReactCrop>
              </div>
            ) : (
              <div className={styles.stageLoading}>
                <Loader2 size={24} className={styles.spin} />
              </div>
            )}
            <span className={styles.stageHint}>
              Drag directly on the image to crop · Drag corners or edges to resize
            </span>
          </div>

          {/* Right: Controls Sidebar */}
          <div className={styles.sidebar}>
            {/* Crop Presets */}
            <div className={styles.section}>
              <div className={styles.sectionHeader}>
                <span className={styles.sectionTitle}>
                  <CropIcon size={13} strokeWidth={2.1} />
                  <span>Crop Ratio</span>
                </span>
                {percentCrop && percentCrop.width >= 1 && (
                  <button
                    type="button"
                    className={styles.inlineLinkBtn}
                    onClick={handleClearCrop}
                    disabled={isApplying}
                  >
                    Clear crop
                  </button>
                )}
              </div>
              <div className={styles.chipRow}>
                {ASPECT_OPTIONS.map((opt) => {
                  const isActive = aspect === opt.value;
                  return (
                    <button
                      key={opt.label}
                      type="button"
                      className={`${styles.chipBtn} ${isActive ? styles.chipBtnActive : ""}`}
                      onClick={() => handleSelectAspect(opt.value)}
                      disabled={isApplying}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Rotate & Flip */}
            <div className={styles.section}>
              <div className={styles.sectionHeader}>
                <span className={styles.sectionTitle}>
                  <RotateCw size={13} strokeWidth={2.1} />
                  <span>Transform</span>
                </span>
                <span className={styles.valueTag}>
                  {(editState.rotate90 + editState.straighten) % 360}°
                </span>
              </div>

              <div className={styles.transformGrid}>
                <button
                  type="button"
                  className={styles.toolBtn}
                  onClick={handleRotateLeft}
                  disabled={isApplying}
                  title="Rotate 90° Left"
                >
                  <RotateCcw size={15} />
                  <span>Left 90°</span>
                </button>
                <button
                  type="button"
                  className={styles.toolBtn}
                  onClick={handleRotateRight}
                  disabled={isApplying}
                  title="Rotate 90° Right"
                >
                  <RotateCw size={15} />
                  <span>Right 90°</span>
                </button>
                <button
                  type="button"
                  className={`${styles.toolBtn} ${editState.flipH ? styles.toolBtnActive : ""}`}
                  onClick={handleFlipH}
                  disabled={isApplying}
                  title="Flip Horizontal"
                >
                  <FlipHorizontal2 size={15} />
                  <span>Flip H</span>
                </button>
                <button
                  type="button"
                  className={`${styles.toolBtn} ${editState.flipV ? styles.toolBtnActive : ""}`}
                  onClick={handleFlipV}
                  disabled={isApplying}
                  title="Flip Vertical"
                >
                  <FlipVertical2 size={15} />
                  <span>Flip V</span>
                </button>
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderLabelRow}>
                  <span>Straighten</span>
                  <span className={styles.sliderVal}>
                    {editState.straighten > 0
                      ? `+${editState.straighten}°`
                      : `${editState.straighten}°`}
                  </span>
                </div>
                <input
                  type="range"
                  min={-45}
                  max={45}
                  step={1}
                  value={editState.straighten}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    setEditState((prev) => ({ ...prev, straighten: val }));
                  }}
                  disabled={isApplying}
                  className={styles.slider}
                />
              </div>
            </div>

            {/* Filter Presets */}
            <div className={styles.section}>
              <div className={styles.sectionHeader}>
                <span className={styles.sectionTitle}>
                  <Sparkles size={13} strokeWidth={2.1} />
                  <span>Filters</span>
                </span>
              </div>
              <div className={styles.chipRow}>
                {FILTER_OPTIONS.map((f) => {
                  const isActive = editState.filter === f.id;
                  return (
                    <button
                      key={f.id}
                      type="button"
                      className={`${styles.chipBtn} ${isActive ? styles.chipBtnActive : ""}`}
                      onClick={() => setEditState((prev) => ({ ...prev, filter: f.id }))}
                      disabled={isApplying}
                    >
                      {f.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Adjustments */}
            <div className={styles.section}>
              <div className={styles.sectionHeader}>
                <span className={styles.sectionTitle}>
                  <Sliders size={13} strokeWidth={2.1} />
                  <span>Adjustments</span>
                </span>
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderLabelRow}>
                  <span>Brightness</span>
                  <span className={styles.sliderVal}>{editState.brightness}%</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={150}
                  step={1}
                  value={editState.brightness}
                  onChange={(e) =>
                    setEditState((prev) => ({ ...prev, brightness: Number(e.target.value) }))
                  }
                  disabled={isApplying}
                  className={styles.slider}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderLabelRow}>
                  <span>Contrast</span>
                  <span className={styles.sliderVal}>{editState.contrast}%</span>
                </div>
                <input
                  type="range"
                  min={50}
                  max={150}
                  step={1}
                  value={editState.contrast}
                  onChange={(e) =>
                    setEditState((prev) => ({ ...prev, contrast: Number(e.target.value) }))
                  }
                  disabled={isApplying}
                  className={styles.slider}
                />
              </div>

              <div className={styles.sliderRow}>
                <div className={styles.sliderLabelRow}>
                  <span>Saturation</span>
                  <span className={styles.sliderVal}>{editState.saturation}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={200}
                  step={1}
                  value={editState.saturation}
                  onChange={(e) =>
                    setEditState((prev) => ({ ...prev, saturation: Number(e.target.value) }))
                  }
                  disabled={isApplying}
                  className={styles.slider}
                />
              </div>
            </div>
          </div>
        </div>

        {/* ── Footer ── */}
        <div className={styles.footer}>
          <button
            type="button"
            className={styles.resetBtn}
            onClick={handleResetAll}
            disabled={isApplying || !hasChanges}
          >
            <RefreshCw size={13} strokeWidth={2.1} />
            <span>Reset All</span>
          </button>

          <div className={styles.footerActions}>
            <button
              type="button"
              className={styles.cancelBtn}
              onClick={onClose}
              disabled={isApplying}
            >
              Cancel
            </button>
            <button
              type="button"
              className={styles.applyBtn}
              onClick={handleApply}
              disabled={isApplying}
            >
              {isApplying ? (
                <>
                  <Loader2 size={14} className={styles.spin} />
                  <span>Applying…</span>
                </>
              ) : (
                <>
                  <Check size={15} strokeWidth={2.4} />
                  <span>Apply Changes</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
