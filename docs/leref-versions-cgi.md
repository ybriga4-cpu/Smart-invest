# Base LeRef — versions des textes et bascule annuelle du CGI

Smart-Invest interroge la base de connaissance partagée **LeRef** (projet
Supabase `hxhwfcnbezokdaprngdu`) via la fonction `public.leref_recherche`.
Chaque document de LeRef porte un **statut** dans `llm.documents.metadata` :

| `metadata.statut` | Effet dans la recherche |
|---|---|
| `en_vigueur` (ou absent) | Recherché normalement. |
| `historique` | **Exclu par défaut.** Inclus seulement si la question est historique (« en 2025 », « ancien régime », « avant la LF 2027 »…), avec la mention `[VERSION HISTORIQUE — édition XXXX]` en tête d'extrait. |
| `abroge` | Idem, avec la mention `[TEXTE ABROGÉ]`. |

Les extraits de sources non officielles (synthèses, presse « Statut C ») sont
marqués `[SOURCE NON OFFICIELLE — à confirmer]` ; le modèle doit leur
préférer un texte officiel.

## Bascule du CGI (ex. arrivée du CGI 2027)

Aucune modification de code n'est nécessaire dans Smart-Invest.

1. **Ingérer le nouveau CGI dans LeRef** (`llm.documents` + `llm.chunks`, même
   découpage par article que l'édition 2026), avec :
   - `type = 'code'`
   - `metadata.domaine = 'fiscal'`
   - `metadata.statut = 'en_vigueur'`
   - `metadata.edition = '2027'`
   - `metadata.chemin` des extraits au même format (`LIVRE … > TITRE … > Article N`),
     pour que le filtre par impôt (IS, IR, TVA, DE, TSAV) fonctionne.
2. **Vérifier** que tous les extraits ont un embedding (`text-embedding-3-small`, 1536) :
   ```sql
   select count(*) from llm.chunks c join llm.documents d on d.id = c.document_id
   where d.metadata->>'edition' = '2027' and c.embedding is null;   -- doit renvoyer 0
   ```
3. **Passer l'ancienne édition en historique** :
   ```sql
   update llm.documents
   set metadata = metadata || '{"statut":"historique"}'
   where titre like 'Code Général des Impôts%' and metadata->>'edition' = '2026';
   ```
4. **Tester** sur l'assistant une question de délai ou de taux : seule
   l'édition 2027 doit être citée ; une question « en 2026 » doit citer
   l'édition 2026 en la signalant comme historique.

Retour arrière : remettre `statut` à `en_vigueur` sur l'édition 2026 (et
`historique` sur la 2027 si nécessaire).

## Texte abrogé

```sql
update llm.documents set metadata = metadata || '{"statut":"abroge"}' where id = '<id du document>';
```

## CGI 2027 (décembre 2026)

Le CGI 2027 est dans la base Smart-Invest, pas dans LeRef : `data/cgi2027_supabase.json`, importé par la tâche
quotidienne `api/cron-vecteurs.js`, qui ne fait rien si l'édition est déjà en place. LeRef garde l'édition 2026 ;
l'assistant et la recherche ne l'utilisent que pour une question sur 2026 ou avant (`api/_lib/leref.js`).
Si le CGI 2027 entre un jour dans LeRef, il sera reconnu par son titre et ne sera pas traité comme ancien.

Édition suivante : `node scripts/preparer-cgi.mjs <fichier.json>` recrée la page de recherche
(`lib/cgi2027.js`) et le fichier d'import. La loi n° 60-26 reste dans la base (`data/lf2027_supabase.json`).
