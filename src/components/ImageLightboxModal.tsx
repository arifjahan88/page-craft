import { useState, useEffect, useCallback, useRef } from "react";
import {
  X,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { formatFileSize } from "../utils/pdfMaker";
import styles from "./ImageLightboxModal.module.css";

export interface LightboxImageItem {
  id: string;
  name: string;
  size: number;
  previewUrl: string;
  isEdited?: boolean;
}

interface ImageLightboxModalProps {
  images: LightboxImageItem[];
  currentIndex: number;
  onChangeIndex: (nextIndex: number) => void;
  onEdit?: (id: string) => void;
  onClose: () => void;
}

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3.0;
const ZOOM_STEP = 0.25;

export function ImageLightboxModal({
  images,
  currentIndex,
  onChangeIndex,
  onEdit,
  onClose,
}: ImageLightboxModalProps) {
  const [zoom, setZoom] = useState(1);
  const [isClosing, setIsClosing] = useState(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const safeIndex = Math.max(0, Math.min(images.length - 1, currentIndex));
  const current = images[safeIndex];
  const hasPrev = safeIndex > 0;
  const hasNext = safeIndex < images.length - 1;

  // Reset zoom when switching images
  useEffect(() => {
    setZoom(1);
  }, [safeIndex]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    };
  }, []);

  const triggerClose = useCallback(() => {
    if (isClosing) return;
    setIsClosing(true);
    closeTimerRef.current = setTimeout(() => {
      onClose();
    }, 180);
  }, [isClosing, onClose]);

  const handlePrev = useCallback(() => {
    if (hasPrev) onChangeIndex(safeIndex - 1);
  }, [hasPrev, onChangeIndex, safeIndex]);

  const handleNext = useCallback(() => {
    if (hasNext) onChangeIndex(safeIndex + 1);
  }, [hasNext, onChangeIndex, safeIndex]);

  const handleZoomIn = useCallback(() => {
    setZoom((z) => Math.min(ZOOM_MAX, Number((z + ZOOM_STEP).toFixed(2))));
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoom((z) => Math.max(ZOOM_MIN, Number((z - ZOOM_STEP).toFixed(2))));
  }, []);

  const handleZoomReset = useCallback(() => {
    setZoom(1);
  }, []);

  // Keyboard shortcuts: Escape, Left/Right arrows, +/- zoom
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        triggerClose();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        handlePrev();
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        handleNext();
      } else if (e.key === "+" || e.key === "=") {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === "-") {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key === "0") {
        e.preventDefault();
        handleZoomReset();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [triggerClose, handlePrev, handleNext, handleZoomIn, handleZoomOut, handleZoomReset]);

  if (!current) return null;

  return (
    <div
      className={`${styles.overlay} ${isClosing ? styles.overlayClosing : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label={`Full screen preview of ${current.name}`}
      onClick={triggerClose}
    >
      {/* ── Top Bar ── */}
      <div className={styles.topBar} onClick={(e) => e.stopPropagation()}>
        <div className={styles.topLeft}>
          <span className={styles.pagePill}>
            Page {safeIndex + 1} / {images.length}
          </span>
          <span className={styles.fileName} title={current.name}>
            {current.name}
          </span>
          <span className={styles.fileSize}>{formatFileSize(current.size)}</span>
          {current.isEdited && <span className={styles.editedPill}>Edited</span>}
        </div>

        <div className={styles.topRight}>
          <div className={styles.zoomGroup}>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={handleZoomOut}
              disabled={zoom <= ZOOM_MIN}
              title="Zoom out (-)"
              aria-label="Zoom out"
            >
              <ZoomOut size={15} />
            </button>
            <span className={styles.zoomLabel}>{Math.round(zoom * 100)}%</span>
            <button
              type="button"
              className={styles.iconBtn}
              onClick={handleZoomIn}
              disabled={zoom >= ZOOM_MAX}
              title="Zoom in (+)"
              aria-label="Zoom in"
            >
              <ZoomIn size={15} />
            </button>
            {zoom !== 1 && (
              <button
                type="button"
                className={styles.iconBtn}
                onClick={handleZoomReset}
                title="Reset zoom (0)"
                aria-label="Reset zoom"
              >
                <RotateCcw size={14} />
              </button>
            )}
          </div>

          {onEdit && (
            <button
              type="button"
              className={styles.editBtn}
              onClick={() => {
                onClose();
                onEdit(current.id);
              }}
              title="Edit this image"
            >
              <SlidersHorizontal size={14} strokeWidth={2.1} />
              <span>Edit</span>
            </button>
          )}

          <button
            type="button"
            className={styles.closeBtn}
            onClick={triggerClose}
            title="Close (Esc)"
            aria-label="Close full-screen viewer"
          >
            <X size={17} strokeWidth={2.2} />
          </button>
        </div>
      </div>

      {/* ── Navigation Arrows ── */}
      {images.length > 1 && (
        <>
          <button
            type="button"
            className={`${styles.navBtn} ${styles.navPrev}`}
            onClick={(e) => {
              e.stopPropagation();
              handlePrev();
            }}
            disabled={!hasPrev}
            title="Previous image (←)"
            aria-label="Previous image"
          >
            <ChevronLeft size={24} strokeWidth={2.2} />
          </button>
          <button
            type="button"
            className={`${styles.navBtn} ${styles.navNext}`}
            onClick={(e) => {
              e.stopPropagation();
              handleNext();
            }}
            disabled={!hasNext}
            title="Next image (→)"
            aria-label="Next image"
          >
            <ChevronRight size={24} strokeWidth={2.2} />
          </button>
        </>
      )}

      {/* ── Animated Image Stage ── */}
      <div
        className={styles.stage}
        onWheel={(e) => {
          if (!e.ctrlKey && !e.metaKey) return;
          e.preventDefault();
          if (e.deltaY < 0) handleZoomIn();
          else handleZoomOut();
        }}
      >
        <div
          key={current.id}
          className={`${styles.imageFrame} ${isClosing ? styles.imageFrameClosing : ""}`}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={() => setZoom((z) => (z === 1 ? 1.8 : 1))}
        >
          <img
            src={current.previewUrl}
            alt={current.name}
            className={styles.fullImg}
            style={{ transform: `scale(${zoom})` }}
            draggable={false}
          />
        </div>
      </div>

      {/* ── Bottom Hint ── */}
      <div className={styles.bottomHint} onClick={(e) => e.stopPropagation()}>
        <span>Double-click image to toggle zoom · ← / → to navigate · Esc to close</span>
      </div>
    </div>
  );
}
