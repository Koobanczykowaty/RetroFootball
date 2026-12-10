// ============================================================
// SoftKeyboard — Typing on a touch screen: a hidden HTML <input>
// gets focus so the phone shows its own keyboard. The scene gets
// the whole text after every change (phone keyboards don't send
// usable key events for letters), plus Enter and Escape.
// Its key events stop at the input, so Phaser doesn't see them twice.
// ============================================================

export interface SoftKeyboardHandlers {
  /** The text changed; return the accepted (filtered) text. */
  onInput(text: string): string;
  onEnter(): void;
  onEscape(): void;
}

export class SoftKeyboard {
  private readonly el: HTMLInputElement;
  private readonly refocus = () => {
    if (document.activeElement !== this.el) this.el.focus();
  };

  constructor(initial: string, private readonly handlers: SoftKeyboardHandlers) {
    const el = document.createElement('input');
    this.el = el;
    el.type = 'text';
    el.value = initial;
    el.autocomplete = 'off';
    el.autocapitalize = 'off';
    el.spellcheck = false;
    el.setAttribute('autocorrect', 'off');
    el.enterKeyHint = 'done';
    // On screen (some phones don't open a keyboard for an off-screen input) but invisible
    Object.assign(el.style, {
      position: 'fixed', left: '0', bottom: '0', width: '1px', height: '1px',
      opacity: '0', border: '0', padding: '0', fontSize: '16px',
    });
    el.addEventListener('input', () => {
      const accepted = this.handlers.onInput(el.value);
      if (accepted !== el.value) el.value = accepted;
    });
    el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        this.handlers.onEnter();
      } else if (e.key === 'Escape') {
        this.handlers.onEscape();
      }
    });
    el.addEventListener('keyup', (e) => e.stopPropagation());
    document.body.appendChild(el);
    el.focus();
    // A phone opens its keyboard only for a focus inside a touch gesture:
    // the next tap anywhere brings it up if this first focus didn't
    window.addEventListener('touchend', this.refocus, true);
  }

  close(): void {
    window.removeEventListener('touchend', this.refocus, true);
    this.el.blur();
    this.el.remove();
  }
}
