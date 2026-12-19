// =====================================================================
// Stockage des segments par épisode, "local-first" :
//  - chaque modification est enregistrée immédiatement dans
//    chrome.storage.local (fonctionne sans cloud) ;
//  - elle est ajoutée à une file d'attente "pending" puis envoyée à
//    Supabase ; en cas d'échec elle sera renvoyée au prochain chargement ;
//  - au chargement d'un épisode, le cloud fait foi une fois la file vidée.
// =====================================================================
'use strict';

const SegmentStore = (() => {
    /** episodeId -> { segments: { type: {start,end} }, pending: { type: 'upsert'|'delete' } } */
    const cache = new Map();
    /** Incrémenté à chaque modification locale, pour ignorer une réponse cloud obsolète. */
    const revisions = new Map();
    const changeListeners = new Set();
    const statusListeners = new Set();

    const storageKey = (episodeId) => CR.EPISODE_KEY_PREFIX + episodeId;
    const emptyRecord = () => ({ segments: {}, pending: {} });

    function emitChange(episodeId) {
        changeListeners.forEach((fn) => fn(episodeId));
    }

    /** status : 'checking' | 'sending' | 'deleting' | 'synced' | 'upToDate' | 'error' | 'disabled' */
    function emitStatus(episodeId, status) {
        statusListeners.forEach((fn) => fn(episodeId, status));
    }

    function bumpRevision(episodeId) {
        revisions.set(episodeId, (revisions.get(episodeId) || 0) + 1);
    }

    async function readRecord(episodeId) {
        if (cache.has(episodeId)) return cache.get(episodeId);
        const stored = (await chrome.storage.local.get(storageKey(episodeId)))[storageKey(episodeId)];
        const record = {
            segments: stored?.segments || {},
            pending: stored?.pending || {}
        };
        // Une autre opération a pu remplir le cache pendant l'attente.
        if (!cache.has(episodeId)) cache.set(episodeId, record);
        return cache.get(episodeId);
    }

    async function writeRecord(episodeId) {
        const record = cache.get(episodeId);
        const isEmpty = !Object.keys(record.segments).length && !Object.keys(record.pending).length;
        if (isEmpty) await chrome.storage.local.remove(storageKey(episodeId));
        else await chrome.storage.local.set({ [storageKey(episodeId)]: record });
    }

    /** Envoie au cloud l'opération en attente pour un type ; retourne true si réussie. */
    async function pushPending(episodeId, type) {
        const record = cache.get(episodeId);
        const operation = record.pending[type];
        if (!operation) return true;

        if (operation === 'upsert') await Cloud.upsertSegment(episodeId, type, record.segments[type]);
        else await Cloud.deleteSegment(episodeId, type);

        // Ne retirer de la file que si aucune nouvelle modification n'a eu lieu entre-temps.
        if (record.pending[type] === operation) {
            delete record.pending[type];
            await writeRecord(episodeId);
        }
        return true;
    }

    async function syncOne(episodeId, type, busyStatus) {
        if (!Settings.isCloudConfigured()) return;
        emitStatus(episodeId, busyStatus);
        try {
            await pushPending(episodeId, type);
            emitStatus(episodeId, 'synced');
        } catch (error) {
            console.warn('[Hayai] Cloud sync failed:', error);
            emitStatus(episodeId, 'error');
        }
    }

    async function mutate(episodeId, type, operation, applyChange) {
        const record = await readRecord(episodeId);
        applyChange(record.segments);
        record.pending[type] = operation;
        bumpRevision(episodeId);
        await writeRecord(episodeId);
        emitChange(episodeId);
        await syncOne(episodeId, type, operation === 'upsert' ? 'sending' : 'deleting');
    }

    return {
        /** Segments connus pour un épisode (synchrone, depuis le cache). */
        get(episodeId) {
            return cache.get(episodeId)?.segments || {};
        },

        /**
         * Charge un épisode : données locales d'abord, puis envoi des
         * modifications en attente et récupération de la version cloud.
         */
        async load(episodeId) {
            await readRecord(episodeId);
            emitChange(episodeId);

            if (!Settings.isCloudConfigured()) {
                emitStatus(episodeId, 'disabled');
                return;
            }

            emitStatus(episodeId, 'checking');
            try {
                const record = cache.get(episodeId);
                for (const type of Object.keys(record.pending)) {
                    await pushPending(episodeId, type);
                }

                const revisionBefore = revisions.get(episodeId);
                const remote = await Cloud.fetchEpisode(episodeId);
                // Ignorer la réponse si l'utilisateur a modifié l'épisode pendant la requête.
                if (revisions.get(episodeId) !== revisionBefore) return;

                record.segments = remote;
                await writeRecord(episodeId);
                emitChange(episodeId);
                emitStatus(episodeId, 'upToDate');
            } catch (error) {
                console.warn('[Hayai] Cloud fetch failed:', error);
                emitStatus(episodeId, 'error');
            }
        },

        set(episodeId, type, segment) {
            return mutate(episodeId, type, 'upsert', (segments) => {
                segments[type] = { start: segment.start, end: segment.end };
            });
        },

        remove(episodeId, type) {
            return mutate(episodeId, type, 'delete', (segments) => {
                delete segments[type];
            });
        },

        onChange(listener) {
            changeListeners.add(listener);
        },

        onStatus(listener) {
            statusListeners.add(listener);
        }
    };
})();
