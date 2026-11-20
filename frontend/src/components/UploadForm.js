import React, { useState, useRef, useCallback } from 'react';
import './UploadForm.css';

// Redaction step (images only): the user drags black boxes over anything
// they don't want leaving their device — typically the name / patient ID
// printed at the top of the report. The boxes are painted onto a canvas
// in the browser and only the redacted image is uploaded, so the original
// (with the name on it) never leaves the device. PDFs can't be edited
// in-browser this way, so they go straight through as before.
function UploadForm({ onUpload, loading }) {
  const [dragActive, setDragActive] = useState(false);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [fileName, setFileName] = useState('');
  const [boxes, setBoxes] = useState([]);
  const [drawing, setDrawing] = useState(null);
  const wrapRef = useRef(null);

  const reset = useCallback(() => {
    setPreviewUrl((url) => {
      if (url) URL.revokeObjectURL(url);
      return null;
    });
    setFileName('');
    setBoxes([]);
    setDrawing(null);
  }, []);

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    const files = e.dataTransfer.files;
    if (files && files[0]) {
      validateAndStage(files[0]);
    }
  };

  const handleChange = (e) => {
    const files = e.target.files;
    if (files && files[0]) {
      validateAndStage(files[0]);
    }
    // Allow picking the same file again after cancelling.
    e.target.value = '';
  };

  const validateAndStage = (file) => {
    const validTypes = ['image/jpeg', 'image/png', 'image/jpg', 'application/pdf'];
    if (!validTypes.includes(file.type)) {
      alert('Please upload a PDF or image file (JPEG/PNG)');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      alert('File size must be less than 10MB');
      return;
    }
    if (file.type === 'application/pdf') {
      // No in-browser redaction for PDFs — upload as-is.
      onUpload(file);
      return;
    }
    setFileName(file.name);
    setBoxes([]);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const pointFromEvent = (e) => {
    const rect = wrapRef.current.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width)),
      y: Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height)),
    };
  };

  const boxAt = (p) =>
    boxes.findIndex(
      (b) => p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h
    );

  const onPointerDown = (e) => {
    if (loading) return;
    const p = pointFromEvent(e);
    const hit = boxAt(p);
    if (hit >= 0) {
      // Tapping an existing box removes it.
      setBoxes((prev) => prev.filter((_, i) => i !== hit));
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    setDrawing({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
  };

  const onPointerMove = (e) => {
    if (!drawing) return;
    const p = pointFromEvent(e);
    setDrawing((d) => ({ ...d, x1: p.x, y1: p.y }));
  };

  const onPointerUp = () => {
    if (!drawing) return;
    const x = Math.min(drawing.x0, drawing.x1);
    const y = Math.min(drawing.y0, drawing.y1);
    const w = Math.abs(drawing.x1 - drawing.x0);
    const h = Math.abs(drawing.y1 - drawing.y0);
    // Ignore accidental taps — a box has to cover something.
    if (w > 0.01 && h > 0.005) {
      setBoxes((prev) => [...prev, { x, y, w, h }]);
    }
    setDrawing(null);
  };

  const currentBoxes = drawing
    ? [
        ...boxes,
        {
          x: Math.min(drawing.x0, drawing.x1),
          y: Math.min(drawing.y0, drawing.y1),
          w: Math.abs(drawing.x1 - drawing.x0),
          h: Math.abs(drawing.y1 - drawing.y0),
        },
      ]
    : boxes;

  const uploadRedacted = () => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      ctx.fillStyle = '#000000';
      boxes.forEach((b) => {
        ctx.fillRect(
          b.x * canvas.width,
          b.y * canvas.height,
          b.w * canvas.width,
          b.h * canvas.height
        );
      });
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            alert('Could not prepare the redacted image — please try again.');
            return;
          }
          const redactedName = fileName.replace(/\.(png|jpe?g)$/i, '') + '-redacted.jpg';
          onUpload(new File([blob], redactedName, { type: 'image/jpeg' }));
          reset();
        },
        'image/jpeg',
        0.92
      );
    };
    img.onerror = () => alert('Could not read the image — please try again.');
    img.src = previewUrl;
  };

  const uploadOriginal = () => {
    // Re-fetch the staged file from the object URL is not possible, so the
    // original is uploaded by re-creating it from the preview blob.
    fetch(previewUrl)
      .then((r) => r.blob())
      .then((blob) => {
        onUpload(new File([blob], fileName, { type: blob.type || 'image/jpeg' }));
        reset();
      });
  };

  if (previewUrl) {
    return (
      <div className="redact-container">
        <h3>Hide anything private first</h3>
        <p>
          Drag over your name, ID or anything else you don&apos;t want shared —
          it&apos;s blacked out on your device, before anything is uploaded.
          Tap a box to remove it.
        </p>
        <div
          className="redact-preview"
          ref={wrapRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
        >
          <img src={previewUrl} alt="Your lab report, ready to redact" draggable={false} />
          {currentBoxes.map((b, i) => (
            <div
              key={i}
              className="redact-box"
              style={{
                left: `${b.x * 100}%`,
                top: `${b.y * 100}%`,
                width: `${b.w * 100}%`,
                height: `${b.h * 100}%`,
              }}
            />
          ))}
        </div>
        <div className="redact-actions">
          <button
            type="button"
            className="redact-btn primary"
            onClick={uploadRedacted}
            disabled={loading}
          >
            {boxes.length > 0
              ? `Black out ${boxes.length === 1 ? '1 area' : `${boxes.length} areas`} & interpret`
              : 'Interpret this image'}
          </button>
          <button
            type="button"
            className="redact-btn"
            onClick={() => setBoxes((prev) => prev.slice(0, -1))}
            disabled={loading || boxes.length === 0}
          >
            Undo last box
          </button>
          <button
            type="button"
            className="redact-btn"
            onClick={() => setBoxes([])}
            disabled={loading || boxes.length === 0}
          >
            Clear boxes
          </button>
        </div>
        <div className="redact-secondary">
          <button type="button" className="redact-link" onClick={uploadOriginal} disabled={loading}>
            Upload without blacking anything out
          </button>
          <span aria-hidden="true"> · </span>
          <button type="button" className="redact-link" onClick={reset} disabled={loading}>
            Choose a different file
          </button>
        </div>
        <p className="redact-note">
          PDFs can&apos;t be blacked out here yet — if your report is a PDF,
          upload a photo/screenshot of it instead to hide your name first.
        </p>
      </div>
    );
  }

  return (
    <div className="upload-container">
      <form
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        className={`upload-form ${dragActive ? 'active' : ''}`}
      >
        <input
          type="file"
          id="file-input"
          onChange={handleChange}
          disabled={loading}
          accept=".pdf,.jpg,.jpeg,.png"
        />
        <label htmlFor="file-input" className="upload-label">
          <div className="upload-icon">📄</div>
          <h3>Drop your lab report here</h3>
          <p>or click to browse</p>
          <small>PDF · JPEG · PNG — max 10MB</small>
        </label>
      </form>
    </div>
  );
}

export default UploadForm;
