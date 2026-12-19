// =====================================================================
// « Se connecter avec Supabase » : OAuth (PKCE) sur la Management API.
//
// 1. start()  : fenêtre d'autorisation Supabase, échange du code via
//               l'Edge Function oauth-token (qui détient le client_secret),
//               puis liste des projets de l'utilisateur.
// 2. select() : crée la table episode_skips dans le projet choisi, récupère
//               sa clé publique, enregistre URL + clé dans les réglages.
//    create()  : variante de select() qui crée d'abord un nouveau projet
//               dans une organisation de l'utilisateur, attend qu'il soit
//               prêt, puis le configure de la même façon.
//
// Le token OAuth ne sert qu'à la configuration : il est gardé en mémoire de
// session (chrome.storage.session) pendant le choix du projet, puis révoqué
// et effacé. La synchro utilise ensuite le client REST habituel (supabase.js).
// =====================================================================
'use strict';

const SupabaseOAuth = (() => {
    const CONFIG = CR.SUPABASE_OAUTH;
    const SESSION_KEY = CR.OAUTH_SESSION_KEY;
    const TIMEOUT_MS = 15000;
    const KEEPALIVE_MS = 20000;
    /** Création d'un projet : intervalle de suivi et délai maximal. */
    const CREATE_POLL_MS = 5000;
    const CREATE_TIMEOUT_MS = 10 * 60 * 1000;
    const NEW_PROJECT_NAME = 'crunchyroll-utilities';
    /** Statuts d'un projet dont la création a échoué. */
    const FAILED_STATUSES = new Set(['INIT_FAILED', 'REMOVED']);

    /** Création en cours dans ce service worker (null sinon). */
    let creationTask = null;

    /** Crée ou met à jour la table et ses droits pour la clé publique (idempotent). */
    const SETUP_SQL = `
create table if not exists public.episode_skips (
  episode_id text not null,
  skip_type text not null check (skip_type in ('intro', 'outro', 'recap', 'preview')),
  start_time double precision not null,
  end_time double precision not null,
  updated_at timestamptz default now(),
  primary key (episode_id, skip_type)
);
alter table public.episode_skips
  alter column start_time type double precision,
  alter column end_time type double precision;
alter table public.episode_skips enable row level security;
grant select, insert, update, delete on public.episode_skips to anon;
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public' and tablename = 'episode_skips' and policyname = 'cr_utilities_anon_access'
  ) then
    create policy cr_utilities_anon_access on public.episode_skips
      for all to anon using (true) with check (true);
  end if;
end
$$;
notify pgrst, 'reload schema';
`;

    /** Erreur dont le message est un code traduit par le popup (cloudError_<code>). */
    const fail = (code) => Object.assign(new Error(code), { code });

    // ---------------------------------------------------------------
    // Fonctions pures (testées unitairement)
    // ---------------------------------------------------------------

    function base64Url(bytes) {
        let binary = '';
        for (const byte of bytes) binary += String.fromCharCode(byte);
        return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    const randomString = (byteLength) => base64Url(crypto.getRandomValues(new Uint8Array(byteLength)));

    /** code_challenge PKCE (S256) d'un code_verifier. */
    async function pkceChallenge(verifier) {
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
        return base64Url(new Uint8Array(digest));
    }

    function buildAuthorizeUrl({ clientId, redirectUri, state, codeChallenge }) {
        const url = new URL(CONFIG.authorizeUrl);
        url.search = new URLSearchParams({
            client_id: clientId,
            redirect_uri: redirectUri,
            response_type: 'code',
            state,
            code_challenge: codeChallenge,
            code_challenge_method: 'S256'
        });
        return url.toString();
    }

    /** Extrait le code de l'URL de retour, après vérification du state. */
    function parseRedirect(responseUrl, expectedState) {
        const params = new URL(responseUrl).searchParams;
        if (params.get('state') !== expectedState) throw new Error('OAuth state mismatch.');
        const error = params.get('error');
        if (error === 'access_denied') throw fail('access_denied');
        if (error) throw new Error(`${error}${params.get('error_description') ? `: ${params.get('error_description')}` : ''}`);
        const code = params.get('code');
        if (!code) throw new Error('No authorization code returned.');
        return code;
    }

    /** Clés utilisables côté client, par préférence : publishable, puis anon (legacy). */
    function publicKeys(keys) {
        const usable = (Array.isArray(keys) ? keys : []).filter((k) => typeof k?.api_key === 'string' && k.api_key);
        return [
            ...usable.filter((k) => k.type === 'publishable'),
            ...usable.filter((k) => k.type !== 'publishable' && k.type !== 'secret' && k.name === 'anon')
        ].map((k) => k.api_key);
    }

    const projectUrl = (ref) => `https://${ref}.supabase.co`;

    /** Groupe de régions Supabase le plus proche, d'après le fuseau horaire du navigateur. */
    function regionGroup(timeZone) {
        const zone = String(timeZone || '');
        if (/^(Europe|Africa|Atlantic)\//.test(zone)) return 'emea';
        if (/^(Asia|Australia|Pacific|Indian)\//.test(zone)) return 'apac';
        return 'americas';
    }

    /** Nom libre pour le nouveau projet : crunchyroll-utilities, puis -2, -3... */
    function uniqueProjectName(projects) {
        const taken = new Set((projects || []).map((p) => p.name));
        if (!taken.has(NEW_PROJECT_NAME)) return NEW_PROJECT_NAME;
        let n = 2;
        while (taken.has(`${NEW_PROJECT_NAME}-${n}`)) n++;
        return `${NEW_PROJECT_NAME}-${n}`;
    }

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    // ---------------------------------------------------------------
    // Réseau
    // ---------------------------------------------------------------

    async function readJson(response) {
        const text = await response.text();
        try {
            return text ? JSON.parse(text) : null;
        } catch {
            return text;
        }
    }

    function httpError(prefix, response, body) {
        const detail = typeof body === 'string' ? body : body?.message || body?.error || '';
        return new Error(`${prefix} HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
    }

    async function api(token, method, path, body) {
        const response = await fetch(`${CONFIG.apiUrl}${path}`, {
            method,
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
            body: body === undefined ? undefined : JSON.stringify(body),
            signal: AbortSignal.timeout(TIMEOUT_MS)
        });
        const data = await readJson(response);
        if (response.status === 401) throw fail('session_expired');
        if (!response.ok) throw httpError('Supabase API', response, data);
        return data;
    }

    async function proxy(payload) {
        const response = await fetch(CONFIG.tokenProxyUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(TIMEOUT_MS)
        });
        const data = await readJson(response);
        if (!response.ok) throw httpError('OAuth', response, data);
        return data;
    }

    // ---------------------------------------------------------------
    // Session OAuth (chrome.storage.session : mémoire, jamais sur disque)
    // ---------------------------------------------------------------

    async function getSession() {
        return (await chrome.storage.session.get(SESSION_KEY))[SESSION_KEY] || null;
    }

    const setSession = (session) => chrome.storage.session.set({ [SESSION_KEY]: session });

    /** Révoque le refresh token (au mieux) puis efface la session. */
    async function endSession(session) {
        await chrome.storage.session.remove(SESSION_KEY);
        if (session?.refreshToken) {
            await proxy({ action: 'revoke', refresh_token: session.refreshToken })
                .catch((error) => console.warn('[Hayai] OAuth token revocation failed:', error));
        }
    }

    /** Garde le service worker en vie pendant que l'utilisateur se connecte. */
    async function withKeepAlive(promise) {
        const timer = setInterval(() => chrome.runtime.getPlatformInfo(), KEEPALIVE_MS);
        try {
            return await promise;
        } finally {
            clearInterval(timer);
        }
    }

    /** Mémorise l'erreur pour le popup, qui a pu se fermer pendant l'autorisation. */
    async function rememberErrors(task) {
        try {
            return await task();
        } catch (error) {
            await endSession(await getSession());
            await setSession({ error: error.message });
            throw error;
        }
    }

    // ---------------------------------------------------------------
    // Étapes
    // ---------------------------------------------------------------

    async function authorize() {
        const redirectUri = chrome.identity.getRedirectURL();
        const verifier = randomString(48);
        const state = randomString(16);
        const url = buildAuthorizeUrl({
            clientId: CONFIG.clientId,
            redirectUri,
            state,
            codeChallenge: await pkceChallenge(verifier)
        });

        let responseUrl;
        try {
            responseUrl = await withKeepAlive(chrome.identity.launchWebAuthFlow({ url, interactive: true }));
        } catch {
            // Fenêtre fermée par l'utilisateur ou autorisation refusée.
            throw fail('access_denied');
        }
        const code = parseRedirect(responseUrl, state);
        const tokens = await proxy({ action: 'exchange', code, code_verifier: verifier, redirect_uri: redirectUri });
        if (!tokens?.access_token) throw new Error('No access token returned.');
        return tokens;
    }

    async function start() {
        if (!SupabaseOAuth.isConfigured()) throw fail('not_configured');
        await endSession(await getSession());

        return rememberErrors(async () => {
            const tokens = await authorize();
            const session = {
                accessToken: tokens.access_token,
                refreshToken: tokens.refresh_token || null,
                expiresAt: Date.now() + (Number(tokens.expires_in) || 3600) * 1000,
                projects: [],
                organizations: []
            };
            try {
                const projects = await api(session.accessToken, 'GET', '/projects');
                session.projects = (projects || []).map(({ ref, name, region, status }) => ({ ref, name, region, status }));
            } catch (error) {
                await endSession(session);
                throw error;
            }
            // Sans le droit organizations:read, on ne propose simplement pas la création.
            try {
                const organizations = await api(session.accessToken, 'GET', '/organizations');
                session.organizations = (organizations || [])
                    .filter((o) => o?.slug)
                    .map(({ slug, name }) => ({ slug, name }));
            } catch (error) {
                if (error.code === 'session_expired') {
                    await endSession(session);
                    throw error;
                }
                console.warn('[Hayai] Could not list Supabase organizations:', error);
            }
            if (!session.projects.length && !session.organizations.length) {
                await endSession(session);
                throw fail('no_project');
            }
            await setSession(session);
            // Toujours proposer le choix, même avec un seul projet : la liste
            // contient aussi « Créer un nouveau projet ».
            return chooseState(session);
        });
    }

    function chooseState(session, error) {
        return {
            phase: 'choose',
            projects: session.projects,
            organizations: session.organizations || [],
            ...(error ? { error } : {})
        };
    }

    /** Teste les clés candidates ; la table vient peut-être d'être créée, d'où les essais répétés. */
    async function findWorkingKey(url, keys) {
        let lastError = fail('no_public_key');
        for (let attempt = 0; attempt < 3; attempt++) {
            if (attempt) await new Promise((resolve) => setTimeout(resolve, 1500));
            for (const key of keys) {
                try {
                    await Supabase.testConnection({ url, key });
                    return key;
                } catch (error) {
                    lastError = error;
                }
            }
        }
        throw lastError;
    }

    async function activeSession() {
        const session = await getSession();
        if (!session?.accessToken || Date.now() > session.expiresAt) throw fail('session_expired');
        return session;
    }

    /** Crée la table, choisit la clé publique et enregistre URL + clé. */
    async function setupProject(session, project) {
        const path = `/projects/${encodeURIComponent(project.ref)}`;
        const keys = publicKeys(await api(session.accessToken, 'GET', `${path}/api-keys`));
        if (!keys.length) throw fail('no_public_key');
        await api(session.accessToken, 'POST', `${path}/database/query`, { query: SETUP_SQL });

        const url = projectUrl(project.ref);
        const key = await findWorkingKey(url, keys);
        await Settings.save({ supabaseUrl: url, supabaseKey: key });
        await endSession(session);
        return { phase: 'connected', projectName: project.name };
    }

    async function select(ref) {
        const session = await activeSession();
        const project = session.projects.find((p) => p.ref === ref);
        if (!project) throw new Error(`Unknown project: ${ref}`);
        if (project.status !== 'ACTIVE_HEALTHY') throw fail('project_inactive');
        // En cas d'erreur la session est gardée : l'utilisateur peut choisir un autre projet.
        return setupProject(session, project);
    }

    /** Attend que le nouveau projet soit prêt, puis le configure (réessaie le temps que tout démarre). */
    async function finishCreation(ref) {
        const deadline = Date.now() + CREATE_TIMEOUT_MS;
        let session = await activeSession();
        const path = `/projects/${encodeURIComponent(ref)}`;

        for (;;) {
            const project = await api(session.accessToken, 'GET', path);
            if (FAILED_STATUSES.has(project?.status)) throw fail('project_create_failed');
            if (project?.status === 'ACTIVE_HEALTHY') break;
            if (Date.now() > deadline) throw fail('project_create_timeout');
            await sleep(CREATE_POLL_MS);
            session = await activeSession();
        }

        // Juste après le démarrage, la base ou les clés peuvent manquer quelques secondes.
        const project = { ref, name: session.creating?.name || ref };
        for (;;) {
            try {
                return await setupProject(session, project);
            } catch (error) {
                if (error.code === 'session_expired' || Date.now() > deadline) throw error;
                console.warn('[Hayai] New project not ready yet, retrying:', error);
                await sleep(CREATE_POLL_MS);
                session = await activeSession();
            }
        }
    }

    /**
     * Suit une création jusqu'au bout. En cas d'échec, la session est gardée
     * avec l'erreur, pour que le popup (peut-être fermé entre-temps) l'affiche
     * et que l'utilisateur puisse choisir un autre projet.
     */
    function trackCreation(ref) {
        creationTask = withKeepAlive(finishCreation(ref))
            .catch(async (error) => {
                const session = await getSession();
                if (session?.accessToken) await setSession({ ...session, creating: null, notice: error.message });
                throw error;
            })
            .finally(() => {
                creationTask = null;
            });
        return creationTask;
    }

    async function create(organizationSlug) {
        if (creationTask) return creationTask;
        const session = await activeSession();
        const organization = (session.organizations || []).find((o) => o.slug === organizationSlug);
        if (!organization) throw new Error(`Unknown organization: ${organizationSlug}`);

        const name = uniqueProjectName(session.projects);
        const created = await api(session.accessToken, 'POST', '/projects', {
            name,
            organization_slug: organization.slug,
            // Mot de passe Postgres aléatoire : l'extension n'en a pas besoin (le SQL passe
            // par la Management API). L'utilisateur peut le réinitialiser depuis Supabase.
            db_pass: randomString(32),
            region_selection: {
                type: 'smartGroup',
                code: regionGroup(Intl.DateTimeFormat().resolvedOptions().timeZone)
            }
        });
        if (!created?.ref) throw new Error('No project returned by Supabase.');

        await setSession({
            ...session,
            projects: [...session.projects, {
                ref: created.ref, name: created.name || name, region: created.region || '', status: created.status || 'COMING_UP'
            }],
            creating: { ref: created.ref, name: created.name || name }
        });
        return trackCreation(created.ref);
    }

    return {
        // Exposés pour les tests.
        base64Url,
        pkceChallenge,
        buildAuthorizeUrl,
        parseRedirect,
        publicKeys,
        projectUrl,
        regionGroup,
        uniqueProjectName,

        isConfigured() {
            return Boolean(CONFIG.clientId && CONFIG.tokenProxyUrl);
        },

        start,
        select,
        create,

        /**
         * État pour le popup :
         * { phase: 'idle' | 'choose' | 'creating' | 'error', projects?, organizations?, projectName?, error? }.
         */
        async status() {
            const session = await getSession();
            if (session?.error) {
                // L'erreur n'est affichée qu'une fois.
                await chrome.storage.session.remove(SESSION_KEY);
                return { phase: 'error', error: session.error };
            }
            if (session?.accessToken && Date.now() <= session.expiresAt) {
                if (session.creating) {
                    // Le service worker a pu redémarrer pendant la création : reprendre le suivi.
                    if (!creationTask) trackCreation(session.creating.ref).catch(() => {});
                    return { phase: 'creating', projectName: session.creating.name };
                }
                if (session.notice) {
                    // Erreur d'une création terminée popup fermé : affichée une fois.
                    await setSession({ ...session, notice: null });
                    return chooseState(session, session.notice);
                }
                return chooseState(session);
            }
            if (session) await endSession(session);
            return { phase: 'idle' };
        },

        async cancel() {
            await endSession(await getSession());
            return { phase: 'idle' };
        }
    };
})();
