// =====================================================================
// Popup de l'extension : connexion Supabase (OAuth ou manuelle), compte à
// rebours et raccourcis clavier.
// =====================================================================
'use strict';

(() => {
    const OAUTH_ENABLED = Boolean(CR.SUPABASE_OAUTH.clientId && CR.SUPABASE_OAUTH.tokenProxyUrl);

    /** Codes d'erreur OAuth traduits (cloudError_<code>) ; les autres sont affichés tels quels. */
    const OAUTH_ERROR_CODES = new Set([
        'access_denied', 'no_project', 'project_inactive', 'no_public_key', 'session_expired', 'not_configured',
        'project_create_failed', 'project_create_timeout'
    ]);

    /** Préfixe des options « Créer un nouveau projet » (suivi du slug de l'organisation). */
    const NEW_PROJECT_PREFIX = 'new:';
    const CREATING_POLL_MS = 3000;

    const form = document.getElementById('cr-settings-form');
    const urlInput = document.getElementById('cr-supa-url');
    const keyInput = document.getElementById('cr-supa-key');
    const countdownInput = document.getElementById('cr-countdown-sec');
    const autoCloseInput = document.getElementById('cr-menu-autoclose-sec');
    const autoCloseResumeInput = document.getElementById('cr-menu-autoclose-resume');
    const statusEl = document.getElementById('cr-status');
    const platformsEl = document.getElementById('cr-platforms');

    const cloud = {
        connected: document.getElementById('cr-cloud-connected'),
        project: document.getElementById('cr-cloud-project'),
        disconnect: document.getElementById('cr-cloud-disconnect'),
        connect: document.getElementById('cr-cloud-connect'),
        connectBtn: document.getElementById('cr-cloud-connect-btn'),
        choose: document.getElementById('cr-cloud-choose'),
        projects: document.getElementById('cr-cloud-projects'),
        use: document.getElementById('cr-cloud-use'),
        cancel: document.getElementById('cr-cloud-cancel'),
        status: document.getElementById('cr-cloud-status'),
        manual: document.getElementById('cr-cloud-manual')
    };

    /** Projets et organisations proposés pendant le choix (null hors de cette étape). */
    let pendingProjects = null;
    let pendingOrganizations = [];
    /** Nom du projet en cours de création (null sinon). */
    let creatingName = null;
    let creatingPoll = null;

    function setStatus(key) {
        statusEl.textContent = key ? I18n.t(key) : '';
    }

    function setCloudStatus(text) {
        cloud.status.textContent = text || '';
    }

    function oauthErrorText(message) {
        if (OAUTH_ERROR_CODES.has(message)) return I18n.t(`cloudError_${message}`);
        return I18n.t('cloudConnectError', [message]);
    }

    function hostOf(url) {
        try {
            return new URL(url).hostname;
        } catch {
            return url;
        }
    }

    const isNewProjectChoice = (value) => value.startsWith(NEW_PROJECT_PREFIX);

    function projectOptions() {
        const inactive = I18n.t('cloudProjectPaused');
        const existing = pendingProjects.map((p) => el('option', {
            value: p.ref,
            text: `${p.name} (${p.region})${p.status === 'ACTIVE_HEALTHY' ? '' : ` — ${inactive}`}`
        }));
        // Une option de création par organisation ; le nom de l'organisation
        // n'est précisé que s'il y en a plusieurs.
        const several = pendingOrganizations.length > 1;
        const create = pendingOrganizations.map((o) => el('option', {
            value: `${NEW_PROJECT_PREFIX}${o.slug}`,
            text: several ? I18n.t('cloudCreateProjectIn', [o.name]) : I18n.t('cloudCreateProject')
        }));
        if (existing.length && create.length) {
            return [...existing, el('option', { disabled: true, text: '──────────' }), ...create];
        }
        return [...existing, ...create];
    }

    /** Le bouton dit « Créer le projet » quand une option de création est choisie. */
    function updateUseButton() {
        cloud.use.textContent = I18n.t(isNewProjectChoice(cloud.projects.value) ? 'cloudCreateAndUse' : 'cloudUseProject');
    }

    function renderCloud() {
        const configured = Settings.isCloudConfigured();
        const creating = creatingName !== null;
        const choosing = Array.isArray(pendingProjects) && !creating;

        cloud.connected.hidden = !configured || choosing || creating;
        cloud.project.textContent = configured ? I18n.t('cloudConnectedTo', [hostOf(Settings.get('supabaseUrl'))]) : '';
        cloud.project.title = cloud.project.textContent;
        cloud.connect.hidden = !OAUTH_ENABLED || configured || choosing || creating;
        cloud.choose.hidden = !choosing;

        if (choosing) {
            const previous = cloud.projects.value;
            cloud.projects.replaceChildren(...projectOptions());
            const options = [...cloud.projects.options];
            if (options.some((o) => o.value === previous && !o.disabled)) cloud.projects.value = previous;
            updateUseButton();
        }
    }

    /** Pendant une création, relire l'état jusqu'à ce qu'elle se termine (le popup a pu être rouvert). */
    function watchCreation(active) {
        if (!active) {
            clearInterval(creatingPoll);
            creatingPoll = null;
            return;
        }
        if (creatingPoll) return;
        creatingPoll = setInterval(async () => {
            const state = await Cloud.oauthStatus().catch(() => null);
            if (state?.phase === 'creating') return;
            await Settings.load();
            fillCredentialInputs();
            applyOAuthState(state);
            if (state?.phase !== 'choose' || !state.error) {
                setCloudStatus(Settings.isCloudConfigured() ? I18n.t('cloudConnectedTo', [hostOf(Settings.get('supabaseUrl'))]) : '');
            }
        }, CREATING_POLL_MS);
    }

    function fillCredentialInputs() {
        urlInput.value = Settings.get('supabaseUrl');
        keyInput.value = Settings.get('supabaseKey');
    }

    /** Applique une réponse { phase, projects?, error? } du service worker. */
    function applyOAuthState(state) {
        pendingProjects = state?.phase === 'choose' ? state.projects : null;
        pendingOrganizations = state?.phase === 'choose' ? state.organizations || [] : [];
        creatingName = state?.phase === 'creating' ? state.projectName : null;
        if (state?.phase === 'error' || (state?.phase === 'choose' && state.error)) {
            setCloudStatus(oauthErrorText(state.error));
        }
        if (creatingName !== null) setCloudStatus(I18n.t('cloudCreatingProject', [creatingName]));
        watchCreation(creatingName !== null);
        renderCloud();
    }

    async function runCloudAction(button, pendingKey, action) {
        button.disabled = true;
        setCloudStatus(I18n.t(pendingKey));
        try {
            const state = await action();
            await Settings.load();
            fillCredentialInputs();
            applyOAuthState(state);
            setCloudStatus(state?.phase === 'connected' ? I18n.t('cloudConnectedOk', [state.projectName]) : '');
        } catch (error) {
            console.warn('[Hayai] Supabase connection failed:', error);
            setCloudStatus(oauthErrorText(error.message));
            // L'état a pu changer (ex. session expirée) : le relire.
            applyOAuthState(await Cloud.oauthStatus().catch(() => null));
        } finally {
            button.disabled = false;
        }
    }

    /** Une case par plateforme, cochée si elle est activée, suivie de ses options propres. */
    function renderPlatforms() {
        platformsEl.replaceChildren(...CR.PLATFORMS.flatMap((platform) => {
            const id = `cr-platform-${platform.id}`;
            const toggle = el('input', {
                type: 'checkbox',
                id,
                'data-platform': platform.id,
                checked: Settings.isPlatformEnabled(platform.id)
            });
            const row = el('div', { class: 'cr-hk-row' },
                el('label', { class: 'cr-hk-label', for: id, text: platform.name }),
                toggle);
            if (!platform.features.length) return [row];

            const features = el('div', { class: 'cr-platform-features' }, platform.features.map((name) => {
                const featureId = `cr-feature-${platform.id}-${name}`;
                return el('div', { class: 'cr-hk-row' },
                    el('label', { class: 'cr-hk-label', for: featureId, text: I18n.t(`feature_${name}`) }),
                    el('input', { type: 'checkbox', id: featureId, 'data-feature': name, checked: Settings.get(name) }));
            }));
            // Options grisées tant que la plateforme est désactivée.
            const syncOff = () => features.classList.toggle('cr-off', !toggle.checked);
            toggle.addEventListener('change', syncOff);
            syncOff();
            return [row, features];
        }));
    }

    /** { autoNextEpisode: true, ... } d'après les cases d'options de plateforme. */
    function featureValues() {
        return Object.fromEntries([...platformsEl.querySelectorAll('input[data-feature]')]
            .map((input) => [input.dataset.feature, input.checked]));
    }

    /** Sections repliables : l'état ouvert/fermé est retenu d'une ouverture du popup à l'autre. */
    function bindGroups() {
        const KEY = 'cr_popup_closed_groups';
        let closed = [];
        try {
            closed = JSON.parse(localStorage.getItem(KEY)) || [];
        } catch { /* valeur illisible : tout ouvert */ }
        const groups = [...document.querySelectorAll('details.cr-group')];
        groups.forEach((group) => {
            group.open = !closed.includes(group.dataset.group);
            group.addEventListener('toggle', () => {
                const now = groups.filter((g) => !g.open).map((g) => g.dataset.group);
                localStorage.setItem(KEY, JSON.stringify(now));
            });
        });
        requestAnimationFrame(() => document.body.classList.add('cr-groups-ready'));
    }

    function disabledPlatforms() {
        return [...platformsEl.querySelectorAll('input[data-platform]')]
            .filter((input) => !input.checked)
            .map((input) => input.dataset.platform);
    }

    async function save(event) {
        event.preventDefault();
        await Settings.save({
            supabaseUrl: urlInput.value,
            supabaseKey: keyInput.value,
            countdownSec: countdownInput.value,
            menuAutoCloseSec: autoCloseInput.value,
            menuAutoCloseResume: autoCloseResumeInput.checked,
            disabledPlatforms: disabledPlatforms(),
            ...featureValues(),
            hotkeys: HotkeyEditor.value()
        });

        // Réafficher les valeurs normalisées (ex. URL sans "/" final).
        urlInput.value = Settings.get('supabaseUrl');
        countdownInput.value = Settings.get('countdownSec');
        autoCloseInput.value = Settings.get('menuAutoCloseSec');
        renderCloud();

        if (!Settings.isCloudConfigured()) {
            setStatus('saved');
            return;
        }
        setStatus('cloudCheck');
        try {
            await Cloud.testConnection();
            setStatus('savedCloudOk');
        } catch (error) {
            console.warn('[Hayai] Supabase connection test failed:', error);
            setStatus('savedCloudError');
        }
    }

    function bindCloud() {
        // La fenêtre d'autorisation peut fermer le popup : le service worker
        // continue seul, et le popup relit l'état à sa prochaine ouverture.
        cloud.connectBtn.addEventListener('click', () =>
            runCloudAction(cloud.connectBtn, 'cloudConnecting', () => Cloud.oauthStart()));

        cloud.projects.addEventListener('change', updateUseButton);

        cloud.use.addEventListener('click', () => {
            const choice = cloud.projects.value;
            if (!isNewProjectChoice(choice)) {
                runCloudAction(cloud.use, 'cloudSettingUp', () => Cloud.oauthSelect(choice));
                return;
            }
            // La création prend une à deux minutes : masquer le choix pendant l'attente.
            creatingName = '';
            renderCloud();
            runCloudAction(cloud.use, 'cloudCreatingStart',
                () => Cloud.oauthCreate(choice.slice(NEW_PROJECT_PREFIX.length)));
        });

        cloud.cancel.addEventListener('click', () =>
            runCloudAction(cloud.cancel, 'cloudCancelling', () => Cloud.oauthCancel()));

        cloud.disconnect.addEventListener('click', async () => {
            await Settings.save({ supabaseUrl: '', supabaseKey: '' });
            fillCredentialInputs();
            renderCloud();
            setCloudStatus(I18n.t('cloudDisconnected'));
        });

        // Réglages modifiés ailleurs (ex. connexion terminée par le service worker).
        Settings.onChange((changed) => {
            if (!changed.includes('supabaseUrl') && !changed.includes('supabaseKey')) return;
            fillCredentialInputs();
            renderCloud();
        });
    }

    async function init() {
        document.documentElement.lang = chrome.i18n.getUILanguage();
        I18n.translate();
        bindGroups();
        countdownInput.min = CR.COUNTDOWN.min;
        countdownInput.max = CR.COUNTDOWN.max;
        autoCloseInput.min = CR.MENU_AUTO_CLOSE.min;
        autoCloseInput.max = CR.MENU_AUTO_CLOSE.max;
        autoCloseInput.step = CR.MENU_AUTO_CLOSE.step;

        await Settings.load();
        fillCredentialInputs();
        countdownInput.value = Settings.get('countdownSec');
        autoCloseInput.value = Settings.get('menuAutoCloseSec');
        autoCloseResumeInput.checked = Settings.get('menuAutoCloseResume');
        renderPlatforms();
        HotkeyEditor.mount(document.getElementById('cr-hotkeys-container'), Settings.get('hotkeys'));

        // Sans app OAuth configurée, le réglage manuel est le seul moyen : l'ouvrir.
        cloud.manual.open = !OAUTH_ENABLED;
        bindCloud();
        renderCloud();
        if (OAUTH_ENABLED) applyOAuthState(await Cloud.oauthStatus().catch(() => null));

        form.addEventListener('submit', save);
    }

    init();
})();
