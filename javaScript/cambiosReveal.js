// Sección "Cambios Físicos" del inicio: cada tile muestra la misma foto en
// dos capas (apagada/blanco y negro vs. color real) y el usuario arrastra
// para revelar el resultado. Solo la primera foto oscila sola como invitación
// a interactuar; el resto arranca quieta a la mitad (pero se puede arrastrar
// igual, a mano, en todas).

function iniciarCambiosReveal() {
    const tiles = document.querySelectorAll(".cambioTile");
    const UMBRAL = 8; // px que tiene que moverse el dedo antes de decidir si es scroll o arrastre

    tiles.forEach((tile, indice) => {
        let dragging = false;
        let tocado = false;
        let pendiente = null; // { pointerId, startX, startY } mientras se decide la dirección del gesto táctil

        function setSplit(clientX) {
            const rect = tile.getBoundingClientRect();
            let pct = ((clientX - rect.left) / rect.width) * 100;
            pct = Math.max(4, Math.min(96, pct));
            tile.style.setProperty("--split", pct + "%");
        }

        tile.addEventListener("pointerdown", (e) => {
            if (e.pointerType === "touch") {
                // en touch no arrancamos el arrastre todavía: esperamos el
                // pointermove para ver si el gesto es horizontal (arrastre) o
                // vertical (scroll de la página) y recién ahí decidimos
                pendiente = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY };
                return;
            }
            dragging = true;
            tocado = true;
            setSplit(e.clientX);
            tile.setPointerCapture(e.pointerId);
        });
        tile.addEventListener("pointermove", (e) => {
            if (dragging) {
                setSplit(e.clientX);
                return;
            }
            if (pendiente && e.pointerId === pendiente.pointerId) {
                const deltaX = e.clientX - pendiente.startX;
                const deltaY = e.clientY - pendiente.startY;
                if (Math.abs(deltaX) > UMBRAL || Math.abs(deltaY) > UMBRAL) {
                    if (Math.abs(deltaX) > Math.abs(deltaY)) {
                        // gesto horizontal: recién acá capturamos el puntero y arrancamos el arrastre
                        dragging = true;
                        tocado = true;
                        tile.setPointerCapture(e.pointerId);
                        setSplit(e.clientX);
                    }
                    pendiente = null; // ya se decidió para un lado o el otro
                }
            }
        });
        function soltar() {
            dragging = false;
            pendiente = null;
        }
        tile.addEventListener("pointerup", soltar);
        tile.addEventListener("pointercancel", soltar);

        if (indice !== 0) return; // el resto se queda quieta a la mitad (50% por default en el CSS)

        let auto = 42 + Math.random() * 16;
        let dir = 1;
        (function loop() {
            if (!tocado && !dragging) {
                auto += dir * 0.15;
                if (auto > 62 || auto < 38) dir *= -1;
                tile.style.setProperty("--split", auto + "%");
            }
            requestAnimationFrame(loop);
        })();
    });
}

document.addEventListener("DOMContentLoaded", iniciarCambiosReveal);
