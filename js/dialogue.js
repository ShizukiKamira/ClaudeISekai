// ---------------------------------------------------------------------------
// Textbox / dialogue overlay system. The game clock stands still while a
// textbox is open, so everything that animates here runs on performance.now().
// ---------------------------------------------------------------------------

const DIALOGUE_BOX_H = 122;
const DIALOGUE_BOX_MARGIN = 16;
const DIALOGUE_TEXT_FONT = "16px 'Segoe UI', sans-serif";
const DIALOGUE_LINE_H = 20;
const DIALOGUE_MAX_LINES = 4; // a longer line of dialogue is split over several boxes
const DIALOGUE_CHARS_PER_SEC = 75;
const DIALOGUE_CHOICE_H = 26;

// show(lines, {
//   speaker, onComplete(),
//   choices: [{ label, onSelect(), mark?: { text, color }, disabled?, cancel? }],
//   panel: { title, lines: [string | { text, color }] }, shown above the choices,
//   instant: true to skip the typewriter
// })
// Choices appear once the last line is fully revealed; picking one closes the
// box and runs its onSelect. Escape picks the one marked `cancel`.
const Dialogue = {
  lines: [],
  index: 0,
  active: false,
  onComplete: null,
  speaker: null,
  choices: null,
  panel: null,
  instant: false,
  cursor: 0,
  pages: [], // the current line, wrapped: a list of boxes, each a list of text rows
  page: 0,
  pageStartedAt: 0,
  queue: [], // conversations started while this one was still open
  hoverPos: null,

  // A conversation started while another is still on screen waits its turn, so
  // neither one's onComplete is ever lost.
  show(lines, opts = {}) {
    if (this.active) {
      this.queue.push({ lines, opts });
      return;
    }
    const { onComplete = null, speaker = null, choices = null, panel = null, instant = false } = opts;
    this.lines = lines;
    this.active = true;
    this.onComplete = onComplete;
    this.speaker = speaker;
    this.choices = choices && choices.length ? choices : null;
    this.panel = panel;
    this.instant = instant;
    this.cursor = this.choices ? Math.max(0, this.choices.findIndex((c) => !c.disabled)) : 0;
    this.hoverPos = { ...Input.mousePos };
    this.startLine(0);
  },

  reset() {
    this.lines = [];
    this.index = 0;
    this.active = false;
    this.onComplete = null;
    this.speaker = null;
    this.choices = null;
    this.panel = null;
    this.queue = [];
  },

  startLine(index) {
    this.index = index;
    ctx.font = DIALOGUE_TEXT_FONT;
    const rows = this.wrap(ctx, this.lines[index] || "", canvas.width - DIALOGUE_BOX_MARGIN * 2 - 36);
    this.pages = [];
    for (let i = 0; i < rows.length; i += DIALOGUE_MAX_LINES) this.pages.push(rows.slice(i, i + DIALOGUE_MAX_LINES));
    this.startPage(0);
  },

  startPage(page) {
    this.page = page;
    this.pageStartedAt = this.instant ? -Infinity : performance.now();
  },

  revealedChars() {
    return Math.floor(((performance.now() - this.pageStartedAt) / 1000) * DIALOGUE_CHARS_PER_SEC);
  },

  pageRevealed() {
    return this.revealedChars() >= this.pages[this.page].reduce((n, row) => n + row.length, 0);
  },

  onLastPage() {
    return this.index >= this.lines.length - 1 && this.page >= this.pages.length - 1;
  },

  choosing() {
    return this.active && !!this.choices && this.onLastPage() && this.pageRevealed();
  },

  // What a confirm press does: finish typing, turn the page, or - at the end -
  // take the highlighted choice or close.
  advance() {
    if (!this.active) return;
    if (!this.pageRevealed()) {
      this.pageStartedAt = -Infinity;
    } else if (this.page < this.pages.length - 1) {
      this.startPage(this.page + 1);
    } else if (this.index < this.lines.length - 1) {
      this.startLine(this.index + 1);
    } else if (this.choices) {
      this.choose(this.cursor);
    } else {
      this.finish(this.onComplete);
    }
  },

  choose(i) {
    const choice = this.choices[i];
    if (!choice || choice.disabled) {
      playSound("error");
      return;
    }
    playSound("menu_select");
    this.finish(choice.onSelect);
  },

  finish(callback) {
    this.active = false;
    this.onComplete = null;
    this.choices = null;
    this.panel = null;
    if (callback) callback();
    if (!this.active && this.queue.length) {
      const next = this.queue.shift();
      this.show(next.lines, next.opts);
    }
  },

  update() {
    if (!this.active) return;
    if (this.choosing()) {
      this.updateChoices();
      return;
    }
    if (Input.confirmPressed() || Input.clickPos) {
      Input.clickPos = null;
      Input.mouseDownPos = null;
      this.advance();
    }
  },

  updateChoices() {
    const n = this.choices.length;
    let step = 0;
    if (Input.wasPressed("ArrowDown") || Input.wasPressed("KeyS")) step = 1;
    if (Input.wasPressed("ArrowUp") || Input.wasPressed("KeyW")) step = -1;
    if (step) {
      do this.cursor = (this.cursor + step + n) % n;
      while (this.choices[this.cursor].disabled && this.choices.some((c) => !c.disabled));
      playSound("menu_move");
    }

    const rects = state.uiHitboxes.dialogueChoices || [];
    // Only a mouse that actually moved takes over the highlight, so one left
    // resting on the panel doesn't fight the arrow keys.
    const mouse = Input.mousePos;
    if (mouse.x !== this.hoverPos.x || mouse.y !== this.hoverPos.y) {
      this.hoverPos = { ...mouse };
      const hover = rects.find((b) => pointInRect(mouse.x, mouse.y, b));
      if (hover && !this.choices[hover.idx].disabled) this.cursor = hover.idx;
    }

    if (Input.clickPos) {
      const hit = rects.find((b) => pointInRect(Input.clickPos.x, Input.clickPos.y, b));
      Input.clickPos = null;
      Input.mouseDownPos = null;
      if (hit) this.choose(hit.idx);
    } else if (Input.confirmPressed()) {
      this.choose(this.cursor);
    } else if (Input.cancelPressed()) {
      const cancel = this.choices.findIndex((c) => c.cancel);
      if (cancel >= 0) this.choose(cancel);
    }
  },

  render(ctx, canvasW, canvasH) {
    state.uiHitboxes.dialogueChoices = [];
    if (!this.active) return;
    const x = DIALOGUE_BOX_MARGIN, w = canvasW - DIALOGUE_BOX_MARGIN * 2;
    const y = canvasH - DIALOGUE_BOX_H - 10;

    ctx.fillStyle = "rgba(10, 14, 12, 0.92)";
    ctx.fillRect(x, y, w, DIALOGUE_BOX_H);
    ctx.strokeStyle = "#e8c97a";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, DIALOGUE_BOX_H);
    drawPixelFrameCorners(ctx, x, y, w, DIALOGUE_BOX_H, 14, "#e8c97a");
    if (this.speaker) this.renderNamePlate(ctx, x + 18, y - 14);

    const text = this.lines[this.index] || "";
    const narration = this.speaker && !text.includes('"');
    ctx.fillStyle = narration ? "#c3cdbd" : "#f2f2ec";
    ctx.font = DIALOGUE_TEXT_FONT;
    let left = this.revealedChars();
    let ty = y + 34;
    for (const row of this.pages[this.page]) {
      if (left <= 0) break;
      ctx.fillText(row.slice(0, left), x + 18, ty);
      left -= row.length;
      ty += DIALOGUE_LINE_H;
    }

    const choosing = this.choosing();
    ctx.fillStyle = "#9aa89a";
    ctx.font = "12px 'Segoe UI', sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(choosing ? "Up / Down to choose - Enter or click" : "Enter / Space / click", x + w - 34, y + DIALOGUE_BOX_H - 10);
    ctx.textAlign = "left";
    if (!choosing && this.pageRevealed()) {
      const bob = Math.floor(performance.now() / 350) % 2 ? 2 : 0;
      const ax = x + w - 28, ay = y + DIALOGUE_BOX_H - 20 + bob;
      ctx.fillStyle = "#e8c97a";
      ctx.fillRect(ax, ay, 12, 3);
      ctx.fillRect(ax + 3, ay + 3, 6, 3);
    }
    if (choosing) this.renderChoices(ctx, canvasW, y - 20);
  },

  renderNamePlate(ctx, x, y) {
    ctx.font = "bold 15px 'Segoe UI', sans-serif";
    const w = ctx.measureText(this.speaker).width + 28, h = 26;
    ctx.fillStyle = "#1d2a20";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "#e8c97a";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = "#e8c97a";
    ctx.fillText(this.speaker, x + 14, y + 18);
  },

  renderChoices(ctx, canvasW, bottom) {
    const pad = 10;
    const markW = this.choices.some((c) => c.mark) ? 20 : 0;
    ctx.font = "14px 'Segoe UI', sans-serif";
    const widest = Math.max(...this.choices.map((c) => ctx.measureText(c.label).width));
    const w = Math.min(420, Math.max(this.panel ? 340 : 200, widest + markW + pad * 2 + 36));
    ctx.font = "12px 'Segoe UI', sans-serif";
    const notes = (this.panel ? this.panel.lines || [] : []).flatMap((l) => {
      const { text, color = "#cfd8cf" } = typeof l === "string" ? { text: l } : l;
      return this.wrap(ctx, text, w - pad * 2 - 8).map((row) => ({ text: row, color }));
    });
    const headH = this.panel ? 24 + notes.length * 16 + 8 : 0;
    const h = headH + this.choices.length * DIALOGUE_CHOICE_H + pad * 2 - 4;
    const x = canvasW - DIALOGUE_BOX_MARGIN - w, y = bottom - h;

    ctx.fillStyle = "rgba(10, 14, 12, 0.94)";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "#e8c97a";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    drawPixelFrameCorners(ctx, x, y, w, h, 10, "#e8c97a");

    if (this.panel) {
      ctx.fillStyle = "#e8c97a";
      ctx.font = "bold 14px 'Segoe UI', sans-serif";
      ctx.fillText(this.panel.title, x + pad + 4, y + 24);
      ctx.font = "12px 'Segoe UI', sans-serif";
      notes.forEach((note, i) => {
        ctx.fillStyle = note.color;
        ctx.fillText(note.text, x + pad + 4, y + 42 + i * 16);
      });
      ctx.fillStyle = "rgba(232,201,122,0.3)";
      ctx.fillRect(x + pad, y + headH + 1, w - pad * 2, 1);
    }

    this.choices.forEach((choice, i) => {
      const ry = y + headH + pad - 2 + i * DIALOGUE_CHOICE_H;
      const selected = i === this.cursor;
      if (selected) {
        ctx.fillStyle = "rgba(232,201,122,0.18)";
        ctx.fillRect(x + 6, ry, w - 12, DIALOGUE_CHOICE_H);
        ctx.fillStyle = "#e8c97a";
        ctx.fillRect(x + pad, ry + 9, 3, 8);
        ctx.fillRect(x + pad + 3, ry + 11, 3, 4);
      }
      const tx = x + pad + 14;
      if (choice.mark) {
        ctx.fillStyle = choice.mark.color;
        ctx.font = "bold 16px 'Segoe UI', sans-serif";
        ctx.fillText(choice.mark.text, tx, ry + 19);
      }
      ctx.fillStyle = choice.disabled ? "#5a6a5a" : selected ? "#f6d97a" : "#f2f2ec";
      ctx.font = "14px 'Segoe UI', sans-serif";
      ctx.fillText(choice.label, tx + markW, ry + 18);
      state.uiHitboxes.dialogueChoices.push({ idx: i, x: x + 6, y: ry, w: w - 12, h: DIALOGUE_CHOICE_H });
    });
  },

  // Breaks text into rows no wider than maxWidth in the current font. A single
  // word too long for a row is split.
  wrap(ctx, text, maxWidth) {
    const rows = [];
    let row = "";
    for (let word of text.split(" ")) {
      const joined = row ? `${row} ${word}` : word;
      if (ctx.measureText(joined).width <= maxWidth) {
        row = joined;
        continue;
      }
      if (row) rows.push(row);
      while (word.length > 1 && ctx.measureText(word).width > maxWidth) {
        let cut = word.length - 1;
        while (cut > 1 && ctx.measureText(word.slice(0, cut)).width > maxWidth) cut--;
        rows.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      row = word;
    }
    rows.push(row);
    return rows;
  },
};

// Draws wrapped text and returns how many rows it took.
function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const rows = Dialogue.wrap(ctx, text, maxWidth);
  rows.forEach((row, i) => ctx.fillText(row, x, y + i * lineHeight));
  return rows.length;
}
