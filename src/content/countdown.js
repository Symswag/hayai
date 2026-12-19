// =====================================================================
// Compte à rebours circulaire affiché avant un skip automatique.
// L'anneau est animé en CSS (une seule transition jusqu'à la fin) ;
// l'animation est relancée si la vidéo est mise en pause, déplacée ou
// si son rythme diverge de plus de DRIFT_TOLERANCE secondes.
// =====================================================================
'use strict';

const Countdown = (() => {
    /** Circonférence du cercle (r = 20) ; doit correspondre à stroke-dasharray dans le CSS. */
    const CIRCUMFERENCE = 126;
    const DRIFT_TOLERANCE = 0.4;

    let root = null;
    let ring = null;
    let label = null;
    /** Instant (performance.now) auquel l'animation en cours atteindra la fin, ou null. */
    let animationEndsAt = null;

    function build() {
        root = el('div', { id: 'cr-countdown-overlay' });
        root.innerHTML = `
            <svg class="cr-spinner" viewBox="0 0 50 50" aria-hidden="true">
                <circle class="cr-spinner-bg" cx="25" cy="25" r="20"></circle>
                <circle class="cr-spinner-progress" cx="25" cy="25" r="20"></circle>
            </svg>`;
        label = el('span', { id: 'cr-countdown-number' });
        root.append(label);
        ring = root.querySelector('.cr-spinner-progress');
    }

    function startAnimation(remaining, total) {
        const progress = Math.min(1, Math.max(0, 1 - remaining / total));
        ring.style.transition = 'none';
        ring.style.strokeDashoffset = String(progress * CIRCUMFERENCE);
        ring.getBoundingClientRect(); // Force le reflow avant la nouvelle transition.
        ring.style.transition = `stroke-dashoffset ${remaining}s linear`;
        ring.style.strokeDashoffset = String(CIRCUMFERENCE);
        animationEndsAt = performance.now() + remaining * 1000;
    }

    return {
        /** Insère l'élément dans les contrôles du lecteur (si absent). */
        mount(video) {
            if (root?.isConnected) return;
            if (!root) build();
            animationEndsAt = null;

            Platform.current.mountCountdown(root, video);
        },

        /** Affiche/actualise le compte à rebours : `remaining` secondes sur `total`. */
        show(remaining, total) {
            if (!root?.isConnected) return;
            const animationRemaining = animationEndsAt === null
                ? null
                : (animationEndsAt - performance.now()) / 1000;
            if (animationRemaining === null || Math.abs(animationRemaining - remaining) > DRIFT_TOLERANCE) {
                startAnimation(remaining, total);
            }
            label.textContent = String(Math.max(1, Math.ceil(remaining)));
            root.classList.add('cr-show');
        },

        hide() {
            animationEndsAt = null;
            root?.classList.remove('cr-show');
        },

        unmount() {
            Countdown.hide();
            root?.remove();
        }
    };
})();
