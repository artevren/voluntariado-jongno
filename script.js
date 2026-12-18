"use strict";
(() => {
  const W = 1080, H = 1700;
  // Apertura exacta de la plantilla, en píxeles de la imagen original.
  const frame = { x: 306, y: 421, w: 469, h: 515 };
  const $ = id => document.getElementById(id);
  const canvas = $("credential");
  const ctx = canvas.getContext("2d");
  const name = $("full-name"), district = $("district"), file = $("photo-input");
  const zoomInput = $("zoom"), panXInput = $("pan-x"), panYInput = $("pan-y");
  const download = $("download"), status = $("status");
  const base = new Image();
  let baseReady = false, photo = null, photoLoading = false, token = 0, objectUrl = null;
  let error = false, drag = null, pendingDownload = false;
  const fonts = { bold: '700', regular: '400' };

  function message(text, type = "") {
    status.textContent = text;
    status.className = "status" + (type ? " " + type : "");
  }
  function normalizedName() {
    return name.value.trim().replace(/\s+/g, " ").toLocaleUpperCase("es");
  }
  function isValid() {
    return baseReady && !photoLoading && photo !== null && normalizedName().length > 0 && Boolean(district.value);
  }
  function updateButton() {
    download.disabled = !isValid() || pendingDownload;
  }
  function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }
  function setFont(size, weight = fonts.bold, italic = false) {
    ctx.font = (italic ? "italic " : "") + weight + " " + size + 'px Montserrat, Arial, sans-serif';
  }
  function fitText(text, width, initial, minimum, italic = false, weight = fonts.bold) {
    let size = initial;
    setFont(size, weight, italic);
    while (ctx.measureText(text).width > width && size > minimum) setFont(--size, weight, italic);
    return size;
  }
  // Alineación por el borde visible del glifo, no por la altura de línea.
  function drawCentered(text, top, size, weight = fonts.bold, italic = false, color = "#fff") {
    setFont(size, weight, italic);
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    const m = ctx.measureText(text);
    ctx.fillText(text, W / 2, top + (m.actualBoundingBoxAscent || size * .78), 930);
  }
  function splitName(text) {
    const words = text.split(" ");
    if (words.length < 2) return [text];
    let best = [text], bestWidth = Infinity;
    setFont(48);
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(" "), b = words.slice(i).join(" ");
      const wider = Math.max(ctx.measureText(a).width, ctx.measureText(b).width);
      if (wider < bestWidth) { bestWidth = wider; best = [a, b]; }
    }
    return best;
  }
  function drawName() {
    const text = normalizedName() || "TU NOMBRE";
    const color = normalizedName() ? "#fff" : "#B6C0D2";
    const largest = fitText(text, 930, 61, 35);
    if (ctx.measureText(text).width > 930 && text.includes(" ")) {
      const lines = splitName(text);
      let sz = 48;
      for (const line of lines) sz = Math.min(sz, fitText(line, 930, 48, 24));
      lines.forEach((line, i) => drawCentered(line, 959 + i * 51, sz, fonts.bold, false, color));
    } else {
      const sz = fitText(text, 930, largest, 22);
      drawCentered(text, 980, sz, fonts.bold, false, color);
    }
    drawCentered(district.value || "Distrito de residencia", 1063, 45, fonts.regular, true, district.value ? "#E4E6ED" : "#B6C0D2");
  }
  function photoTransform() {
    if (!photo) return null;
    const zoom = Number(zoomInput.value);
    const scale = Math.max(frame.w / photo.naturalWidth, frame.h / photo.naturalHeight) * zoom;
    const width = photo.naturalWidth * scale, height = photo.naturalHeight * scale;
    const extraX = Math.max(0, width - frame.w), extraY = Math.max(0, height - frame.h);
    return {
      width, height, extraX, extraY,
      x: frame.x - extraX / 2 + (Number(panXInput.value) / 100) * extraX / 2,
      y: frame.y - extraY / 2 + (Number(panYInput.value) / 100) * extraY / 2
    };
  }
  function drawPhoto() {
    ctx.save();
    ctx.beginPath();
    ctx.rect(frame.x, frame.y, frame.w, frame.h);
    ctx.clip();
    ctx.fillStyle = "#DFE2E9";
    ctx.fillRect(frame.x, frame.y, frame.w, frame.h);
    if (photo) {
      let t = photoTransform();
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(photo, t.x, t.y, t.width, t.height);
    } else {
      drawCentered("TU FOTOGRAFÍA", 637, 33, fonts.bold, false, "#5E6D83");
      drawCentered("Sube una imagen", 685, 26, fonts.regular, false, "#788599");
    }
    ctx.restore();
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    if (!baseReady) {
      ctx.fillStyle = "#0B1529";
      ctx.fillRect(0, 0, W, H);
      drawCentered(error ? "Plantilla no disponible" : "Cargando credencial…", 810, 39, fonts.regular);
      return;
    }
    drawPhoto();
    ctx.drawImage(base, 0, 0, W, H);
    drawName();
  }
  function changed() {
    draw();
    updateButton();
    if (error) return;
    message(photoLoading ? "Cargando fotografía…" : isValid() ? "¡Todo listo! Puedes descargar tu credencial." : "Completa los tres campos para descargar tu credencial.");
  }
  function resetPhoto() {
    zoomInput.value = "1"; panXInput.value = "0"; panYInput.value = "0";
    $("zoom-value").textContent = "100%";
  }
  function failPhoto(text) {
    photo = null; photoLoading = false; error = true; file.value = "";
    canvas.classList.remove("has-photo");
    $("photo-controls").hidden = true;
    $("photo-label").textContent = "Subir fotografía";
    message(text, "error"); draw(); updateButton();
  }
  function loadPhoto() {
    const serial = ++token;
    const selection = file.files && file.files[0];
    error = false;
    if (!selection) { photoLoading = false; changed(); return; }
    if (!selection.type.startsWith("image/")) { failPhoto("Elige una fotografía en formato JPG, PNG o WebP."); return; }
    if (selection.size > 25 * 1024 * 1024) { failPhoto("La imagen supera 25 MB. Elige una imagen más pequeña."); return; }
    photoLoading = true;
    photo = null;
    $("photo-controls").hidden = true;
    canvas.classList.remove("has-photo");
    $("photo-label").textContent = selection.name;
    changed();
    const img = new Image();
    const url = URL.createObjectURL(selection);
    img.onload = () => {
      if (serial !== token) { URL.revokeObjectURL(url); return; }
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      objectUrl = url;
      photo = img; photoLoading = false;
      resetPhoto();
      $("photo-controls").hidden = false;
      canvas.classList.add("has-photo");
      error = false; changed();
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      if (serial === token) failPhoto("No se pudo abrir esa imagen. Prueba con JPG, PNG o WebP.");
    };
    img.src = url;
  }

  name.addEventListener("input", changed);
  district.addEventListener("change", changed);
  file.addEventListener("change", loadPhoto);
  [zoomInput, panXInput, panYInput].forEach(el => el.addEventListener("input", () => {
    $("zoom-value").textContent = Math.round(Number(zoomInput.value) * 100) + "%";
    changed();
  }));
  $("reset-photo").addEventListener("click", () => { resetPhoto(); changed(); });
  // Arrastrar dentro del retrato; los deslizadores ofrecen una alternativa accesible.
  function point(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * W / rect.width, y: (event.clientY - rect.top) * H / rect.height };
  }
  canvas.addEventListener("pointerdown", event => {
    if (!photo || event.button !== 0) return;
    const p = point(event);
    if (p.x < frame.x || p.x > frame.x + frame.w || p.y < frame.y || p.y > frame.y + frame.h) return;
    const t = photoTransform();
    drag = { id: event.pointerId, start: p, x: Number(panXInput.value), y: Number(panYInput.value), t };
    canvas.setPointerCapture(event.pointerId);
    canvas.classList.add("dragging");
  });
  canvas.addEventListener("pointermove", event => {
    if (!drag || drag.id !== event.pointerId) return;
    const p = point(event);
    if (drag.t.extraX > 0) panXInput.value = String(clamp(drag.x + (p.x - drag.start.x) * 200 / drag.t.extraX, -100, 100));
    if (drag.t.extraY > 0) panYInput.value = String(clamp(drag.y + (p.y - drag.start.y) * 200 / drag.t.extraY, -100, 100));
    changed();
  });
  function endDrag() { drag = null; canvas.classList.remove("dragging"); }
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag);
  canvas.addEventListener("lostpointercapture", endDrag);

  $("credential-form").addEventListener("submit", async event => {
    event.preventDefault();
    if (!isValid() || pendingDownload) return;
    pendingDownload = true; updateButton();
    try {
      if (document.fonts) await document.fonts.ready;
      draw();
      const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("No se pudo exportar el PNG.");
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const slug = normalizedName().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "").slice(0, 90);
      link.href = url;
      link.download = "Credencial_Jongno_" + (slug || "Voluntariado") + ".png";
      document.body.appendChild(link); link.click(); link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      message("Tu credencial está lista. ¡Gracias por compartir tu tiempo!", "success");
    } catch (err) {
      console.error(err);
      message("No se pudo descargar. Vuelve a intentarlo.", "error");
    } finally {
      pendingDownload = false; updateButton();
    }
  });

  base.onload = () => {
    if (base.naturalWidth !== W || base.naturalHeight !== H) {
      error = true; message("La plantilla debe medir 1080 × 1700 px.", "error"); draw(); return;
    }
    baseReady = true; changed();
  };
  base.onerror = () => {
    error = true; message("No se encontró assets/01_credencial_base.png. Comprueba el nombre del archivo y la carpeta.", "error"); draw();
  };
  base.src = "assets/01_credencial_base.png";
  draw();
  if (document.fonts) {
    Promise.all([
      document.fonts.load('700 61px Montserrat'),
      document.fonts.load('italic 400 45px Montserrat'),
      document.fonts.load('400 26px Montserrat')
    ]).then(() => draw()).catch(() => draw());
  }
})();
