export const screenshotStyles = `
.devver-comment-editor{transform:none;animation:devver-capture-in 150ms ease;max-height:calc(100dvh - 24px);overflow-y:auto}
@keyframes devver-capture-in{from{opacity:0}to{opacity:1}}
.devver-capture-controls{display:flex;flex-direction:column;gap:8px;font:12px var(--devver-font)}
.devver-capture-controls button,.devver-capture-review button,.devver-page-selection button,.devver-saved-capture button{background:var(--devver-bg-elevated);color:var(--devver-text);border:1px solid var(--devver-border);border-radius:var(--devver-radius);padding:8px 10px;font:inherit;cursor:pointer}
.devver-capture-controls button:focus-visible,.devver-capture-review button:focus-visible,.devver-page-selection button:focus-visible,.devver-saved-capture button:focus-visible{outline:2px solid var(--devver-accent);outline-offset:2px}
.devver-capture-controls button:disabled,.devver-capture-review button:disabled{opacity:.5;cursor:default}
.devver-capture-controls small,.devver-capture-controls p{margin:0;color:var(--devver-text-secondary);line-height:1.5}
.devver-capture-thumbnail{display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px;max-height:280px;overflow-y:auto}
.devver-capture-item{min-width:0;padding:8px;border:1px solid var(--devver-border);border-radius:8px}
.devver-capture-item>div{display:flex;flex-wrap:wrap;gap:4px}
.devver-capture-thumbnail canvas{display:block;width:100%;height:100px;object-fit:contain;background:var(--devver-bg-dark);border-radius:6px;margin-bottom:8px}
.devver-screenshot-preview canvas[hidden]{display:none}
.devver-capture-thumbnail[hidden],.devver-saved-capture[hidden]{display:none}
.devver-capture-review{position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,.8);display:grid;place-items:center;pointer-events:auto;font:13px var(--devver-font);color:var(--devver-text)}
.devver-capture-review section{box-sizing:border-box;width:min(920px,calc(100vw - 24px));max-height:calc(100dvh - 24px);overflow:auto;background:var(--devver-bg-card);border:1px solid var(--devver-border);border-radius:12px;padding:20px;box-shadow:var(--devver-shadow-lg)}
.devver-capture-review h2{margin:0 0 12px;font-size:18px}.devver-capture-review p{line-height:1.5;color:var(--devver-text-secondary)}
.devver-capture-canvas{display:grid;place-items:center;background:var(--devver-bg-dark);border:1px solid var(--devver-border);border-radius:8px;overflow:hidden}
.devver-capture-canvas canvas{display:block;max-width:100%;max-height:50dvh;width:auto;height:auto;touch-action:auto;cursor:default}
.devver-capture-review[data-blur-active=true] canvas{touch-action:none;cursor:crosshair}
.devver-capture-actions{display:flex;justify-content:flex-end;flex-wrap:wrap;gap:8px;margin-top:12px}
.devver-capture-history button{display:grid;place-items:center;min-width:36px;height:36px;padding:8px}
.devver-capture-review [data-action=blur][aria-pressed=true]{background:var(--devver-accent);color:var(--devver-bg-dark);border-color:var(--devver-accent)}
.devver-capture-review [data-action=use]{background:var(--devver-accent);color:var(--devver-bg-dark);font-weight:600}
:host([data-devver-selecting]) > :not(style):not(.devver-page-selection){display:none!important}
.devver-page-selection{position:fixed;inset:0;z-index:2147483647;pointer-events:auto;touch-action:none;cursor:crosshair;font:13px var(--devver-font);color:var(--devver-text);background:rgba(0,0,0,.08)}
.devver-selection-controls{position:absolute;top:12px;left:50%;transform:translateX(-50%);z-index:2;display:flex;flex-direction:column;gap:8px;box-sizing:border-box;max-width:calc(100vw - 24px);width:max-content;padding:14px 16px;background:var(--devver-bg-card);border:1px solid var(--devver-border);border-radius:12px;box-shadow:var(--devver-shadow-lg);cursor:default}
.devver-selection-controls div{display:flex;flex-wrap:wrap;gap:8px}.devver-selection-controls span{color:var(--devver-text-secondary)}
.devver-page-selection [data-selection=use]{background:var(--devver-accent);color:var(--devver-bg-dark)}
.devver-page-selection button:disabled{opacity:.5;cursor:default}
.devver-selection-rectangle{position:absolute;pointer-events:none;box-sizing:border-box;border:2px solid #83a2ff;box-shadow:0 0 0 9999px rgba(0,0,0,.45);background:rgba(100,140,255,.07)}
.devver-selection-rectangle[hidden]{display:none}
.devver-saved-capture{margin-top:16px}.devver-saved-capture-list{display:grid;gap:10px}.devver-saved-capture canvas{display:block;max-width:100%;max-height:260px;object-fit:contain;border-radius:6px;margin-bottom:8px}.devver-saved-capture p{font-size:12px;margin:8px 0!important}
`;
