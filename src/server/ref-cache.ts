import "server-only";

/**
 * Données de référence (églises, villes, listes, départements, comptes, circuits, réglages) :
 * gardées en cache côté serveur entre les requêtes pour économiser les lectures Appwrite.
 * Vidé par revalidateApp({ ref: true }) après chaque action d'administration ou import ; 5 minutes au plus sinon.
 */
export const REF_TAG = "ref";
export const REF_CACHE = { tags: [REF_TAG], revalidate: 300 };
