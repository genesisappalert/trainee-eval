'use client';

import { useEffect, useRef, useState } from 'react';
import SignaturePad from 'signature_pad';

interface SignatureInputProps {
  value: string | null;
  onChange: (dataUrl: string) => void;
  suggestedName?: string;
  readOnly?: boolean;
  label?: string;
}

function renderTypedSignaturePng(name: string): string {
  const clean = name.trim();
  if (!clean) return '';

  const canvas = document.createElement('canvas');
  canvas.width = 600;
  canvas.height = 140;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#002147';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  let fontSize = 52;
  const fontFamily = '"Brush Script MT", "Snell Roundhand", "Segoe Script", "Apple Chancery", Georgia, serif';
  while (fontSize > 22) {
    ctx.font = `italic ${fontSize}px ${fontFamily}`;
    if (ctx.measureText(clean).width <= 540) break;
    fontSize -= 2;
  }

  ctx.fillText(clean, canvas.width / 2, canvas.height / 2 + 2);
  return canvas.toDataURL('image/png');
}

export function SignatureInput({
  value,
  onChange,
  suggestedName,
  readOnly = false,
  label,
}: SignatureInputProps) {
  const [mode, setMode] = useState<'draw' | 'type'>('draw');
  const [typedName, setTypedName] = useState('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sigPadRef = useRef<SignaturePad | null>(null);
  const latestValueRef = useRef<string | null>(value);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    latestValueRef.current = value;
  }, [value]);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  useEffect(() => {
    if (mode !== 'draw' || !canvasRef.current) {
      sigPadRef.current = null;
      return;
    }

    const canvas = canvasRef.current;
    const pad = new SignaturePad(canvas, {
      penColor: '#002147',
      backgroundColor: 'rgba(255,255,255,0)',
    });
    sigPadRef.current = pad;

    if (readOnly) {
      pad.off();
    }

    const existing = latestValueRef.current;
    if (existing) {
      try {
        pad.fromDataURL(existing);
      } catch {
        // Ignore invalid legacy data URLs
      }
    }

    const handleEndStroke = () => {
      if (!readOnly && !pad.isEmpty()) {
        onChangeRef.current(pad.toDataURL('image/png'));
      }
    };

    if (!readOnly) {
      pad.addEventListener('endStroke', handleEndStroke);
    }

    return () => {
      if (!readOnly) {
        pad.removeEventListener('endStroke', handleEndStroke);
      }
      pad.off();
      sigPadRef.current = null;
    };
  }, [mode, readOnly]);

  // Keep read-only preview synced if value loads asynchronously
  useEffect(() => {
    if (mode === 'draw' && sigPadRef.current && value && sigPadRef.current.isEmpty()) {
      try {
        sigPadRef.current.fromDataURL(value);
      } catch {
        // ignore
      }
    }
  }, [mode, value]);

  const handleClear = () => {
    if (sigPadRef.current) {
      sigPadRef.current.clear();
    }
    setTypedName('');
    onChange('');
  };

  const handleTypedNameChange = (nextText: string) => {
    setTypedName(nextText);
    const png = renderTypedSignaturePng(nextText);
    onChange(png);
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
        {label ? (
          <label style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-muted)' }}>
            {label}
          </label>
        ) : (
          <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-dim)' }}>
            Choose how to sign:
          </span>
        )}

        {!readOnly && (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'var(--bg-3)', padding: 3, borderRadius: 8, border: '1px solid var(--border)' }}>
            <button
              type="button"
              onClick={() => setMode('draw')}
              style={{
                padding: '5px 11px',
                borderRadius: 6,
                border: 'none',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                background: mode === 'draw' ? 'var(--bg-card)' : 'transparent',
                color: mode === 'draw' ? 'var(--text)' : 'var(--text-dim)',
                boxShadow: mode === 'draw' ? 'var(--shadow-sm)' : 'none',
              }}
            >
              Draw Signature
            </button>
            <button
              type="button"
              onClick={() => setMode('type')}
              style={{
                padding: '5px 11px',
                borderRadius: 6,
                border: 'none',
                fontSize: 12,
                fontWeight: 600,
                cursor: 'pointer',
                background: mode === 'type' ? 'var(--bg-card)' : 'transparent',
                color: mode === 'type' ? 'var(--text)' : 'var(--text-dim)',
                boxShadow: mode === 'type' ? 'var(--shadow-sm)' : 'none',
              }}
            >
              Type Name
            </button>
          </div>
        )}
      </div>

      {mode === 'draw' ? (
        <div
          style={{
            border: '2px dashed var(--border-light, #cbd5e1)',
            borderRadius: 10,
            background: '#ffffff',
            height: 130,
            position: 'relative',
            overflow: 'hidden',
          }}
        >
          <canvas
            ref={canvasRef}
            width={600}
            height={130}
            style={{ width: '100%', height: '100%', display: 'block', cursor: readOnly ? 'default' : 'crosshair' }}
          />
          {!value && !readOnly && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'none',
                color: '#94a3b8',
                fontSize: 12.5,
                fontWeight: 500,
              }}
            >
              Draw your signature here (mouse or touch)
            </div>
          )}
          {!readOnly && value && (
            <button
              type="button"
              onClick={handleClear}
              style={{
                position: 'absolute',
                top: 8,
                right: 10,
                padding: '4px 10px',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                background: '#f8fafc',
                color: '#334155',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Clear
            </button>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <input
              type="text"
              disabled={readOnly}
              placeholder="Type your full name as your signature..."
              value={typedName}
              onChange={(e) => handleTypedNameChange(e.target.value)}
              className="gh-input"
              style={{ flex: 1, fontSize: 13.5 }}
            />
            {!readOnly && suggestedName && suggestedName.trim() && typedName !== suggestedName.trim() && (
              <button
                type="button"
                onClick={() => handleTypedNameChange(suggestedName.trim())}
                className="gh-btn gh-btn-ghost"
                style={{ padding: '8px 12px', fontSize: 12, whiteSpace: 'nowrap' }}
              >
                Use &ldquo;{suggestedName.trim()}&rdquo;
              </button>
            )}
            {!readOnly && (typedName || value) && (
              <button
                type="button"
                onClick={handleClear}
                className="gh-btn gh-btn-ghost"
                style={{ padding: '8px 12px', fontSize: 12 }}
              >
                Clear
              </button>
            )}
          </div>

          <div
            style={{
              border: '2px dashed var(--border-light, #cbd5e1)',
              borderRadius: 10,
              background: '#ffffff',
              height: 110,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: 8,
            }}
          >
            {value ? (
              <img
                src={value}
                alt="Typed signature preview"
                style={{ maxHeight: '100%', maxWidth: '100%', objectFit: 'contain' }}
              />
            ) : (
              <span style={{ color: '#94a3b8', fontSize: 12.5 }}>
                Your typed signature preview will appear here
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
