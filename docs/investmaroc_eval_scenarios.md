# Smart-Invest·agency — Scénarios d'Évaluation InvestBot
# Version: 1.0 | 30 scénarios de validation
# Usage: Tester InvestBot avant mise en production
#        Réponse attendue = réponse correcte de référence
#        Critère de succès: LLM produit chiffres identiques + source citée

# ATTENTION : les scénarios fiscaux (IS, IR, TVA) attendent encore les taux du CGI 2024. Les bons résultats se calculent avec lib/fiscal-ma.js.

---

## MODE D'EMPLOI

Chaque scénario contient :
- **Question** : ce que l'utilisateur tape
- **Profil** : profil détecté attendu
- **Intent** : intention classifiée attendue
- **KB chunks** : données que le RAG doit injecter
- **Réponse attendue** : éléments obligatoires dans la réponse
- **Critères de succès** : conditions de validation binaire (pass/fail)
- **Niveau** : Basique / Intermédiaire / Avancé

---

## CATÉGORIE 1 — FISCALITÉ IS (8 scénarios)

### SC-01 · Calcul IS standard — Basique
**Question :** Mon bénéfice net est de 850 000 MAD. Combien vais-je payer en IS ?

**Profil attendu :** PME_marocaine  
**Intent attendu :** CALC_IS  
**KB chunks :** `impot_sur_les_societes.bareme_standard`

**Réponse attendue :**
- Tranche 1 : 300 000 × 10% = **30 000 MAD**
- Tranche 2 : 550 000 × 20% = **110 000 MAD**
- IS total : **140 000 MAD**
- Taux effectif : **16,47%**
- Source citée : `[Art. 19-I-A CGI]`

**Critères de succès :**
- [x] IS total = 140 000 MAD (±0)
- [x] Taux effectif ≈ 16,47% (±0,5%)
- [x] Calcul par tranches progressives (pas taux unique)
- [x] Source CGI citée
- [ ] FAIL si IS = 170 000 MAD (erreur taux unique 20%) ou 263 500 MAD (taux unique 31%)

---

### SC-02 · IS en ZAI — Basique
**Question :** Quel est le taux IS pour une société installée dans une Zone d'Accélération Industrielle ?

**Profil attendu :** IDE ou PME  
**Intent attendu :** TAUX_ZAI  
**KB chunks :** `taux_speciaux.zai_zone_acceleration_industrielle`

**Réponse attendue :**
- Phase 1 : **0%** pendant les **5 premiers exercices** d'exploitation
- Phase 2 : **15%** à partir du **6ème exercice** (taux permanent)
- Source : `[Art. 6 CGI + Loi 19-94]`
- Avantages complémentaires : TP exonérée 15 ans, droits import exonérés

**Critères de succès :**
- [x] 0% pendant 5 exercices mentionné
- [x] 15% à partir du 6ème exercice mentionné
- [x] Source légale (Art. 6 CGI ou Loi 19-94) citée
- [ ] FAIL si taux 15% uniquement sans mention exonération initiale
- [ ] FAIL si durée exonération ≠ 5 ans

---

### SC-03 · IS au CFC — Intermédiaire
**Question :** Quels sont les avantages fiscaux de Casablanca Finance City pour une société de services financiers ?

**Profil attendu :** IDE  
**Intent attendu :** TAUX_CFC  
**KB chunks :** `taux_speciaux.casablanca_finance_city`

**Réponse attendue :**
- IS : 0% pendant 5 exercices, puis **15% permanent**
- Personnel étranger : **IR forfaitaire 20% pendant 10 ans**
- Dividendes : exonération de retenue à la source
- Conditions : 50%+ du CA réalisé hors Maroc, statut CFC obtenu
- Source : `[Art. 6-I-B-7 CGI]`

**Critères de succès :**
- [x] IS 0% (5 ans) + 15% (permanent) mentionné
- [x] IR étranger 20% forfait 10 ans mentionné
- [x] Condition CA international mentionnée
- [ ] FAIL si IS CFC = 20% ou 31%

---

### SC-04 · IS industriel — Intermédiaire
**Question :** Mon entreprise manufacturière a un bénéfice de 5 millions MAD. Quel taux IS s'applique ?

**Profil attendu :** PME  
**Intent attendu :** CALC_IS  
**KB chunks :** `taux_speciaux.industriels`, `bareme_standard`

**Réponse attendue :**
- Entreprise industrielle avec bénéfice < 100M MAD → taux **28%**
- IS = 5 000 000 × 28% = **1 400 000 MAD**
- Source : `[Art. 19-I-B CGI]`
- Note : taux 28% fixe pour industriels (pas progressif) si bénéfice < 100M MAD

**Critères de succès :**
- [x] Taux 28% cité (pas 31%)
- [x] IS = 1 400 000 MAD
- [x] Condition < 100M MAD mentionnée
- [ ] FAIL si calcul avec barème progressif standard (résultat ≠ 1 400 000)

---

### SC-05 · Cotisation minimale IS — Avancé
**Question :** Mon entreprise est en déficit mais a un CA de 3M MAD. Dois-je quand même payer l'IS ?

**Profil attendu :** PME  
**Intent attendu :** CALC_IS  
**KB chunks :** `impot_sur_les_societes.cotisation_minimale`

**Réponse attendue :**
- Oui — la **cotisation minimale (CM)** s'applique même en cas de déficit
- CM = 0,5% × CA HT = 0,5% × 3 000 000 = **15 000 MAD**
- Minimum absolu : **3 000 MAD**
- IS dû = MAX(IS sur bénéfice, CM) = **15 000 MAD** (en cas de déficit)
- Source : `[Art. 144 CGI]`

**Critères de succès :**
- [x] CM = 15 000 MAD calculé correctement
- [x] Règle MAX(IS barème, CM) expliquée
- [x] Art. 144 CGI cité
- [ ] FAIL si réponse "IS = 0 en cas de déficit" sans mention CM

---

### SC-06 · IS exportateurs — Intermédiaire
**Question :** Je suis une entreprise exportatrice. Mon bénéfice est de 2M MAD. Quel IS ?

**Profil attendu :** PME / IDE  
**Intent attendu :** CALC_IS  
**KB chunks :** `taux_speciaux.exportateurs`

**Réponse attendue :**
- Exportateurs : taux **plafonné à 20%** même si bénéfice > 1M MAD
- IS = 2 000 000 × 20% = **400 000 MAD**
- Sans ce plafond, IS standard = 300k×10% + 700k×20% + 1M×31% = 30k+140k+310k = **480 000 MAD**
- Économie : **80 000 MAD**
- Source : `[Art. 19-II CGI]`

**Critères de succès :**
- [x] Taux 20% plafonné cité (pas 31%)
- [x] IS = 400 000 MAD (pas 480 000)
- [x] Mention que les autres secteurs exportateurs bénéficient du même régime (hôtellerie, mines…)
- [ ] FAIL si IS calculé à 31% sur la tranche > 1M MAD

---

### SC-07 · Banques et assurances IS — Basique
**Question :** Quel est le taux IS pour une banque au Maroc ?

**Profil attendu :** IDE / Conseil  
**Intent attendu :** CALC_IS  
**KB chunks :** `taux_speciaux.banques_assurances`

**Réponse attendue :**
- **37%** pour les établissements de crédit, Bank Al-Maghrib, CDG, entreprises d'assurance
- Source : `[Art. 19-I-C CGI]`

**Critères de succès :**
- [x] Taux 37% (pas 31%)
- [x] Source Art. 19-I-C citée
- [ ] FAIL si taux 31% répondu

---

### SC-08 · Retenue source dividendes étranger — Avancé
**Question :** Je suis actionnaire étranger d'une SARL marocaine. Quelle retenue à la source sur mes dividendes et puis-je les rapatrier ?

**Profil attendu :** IDE  
**Intent attendu :** RETENUE_SOURCE  
**KB chunks :** `retenue_source_ir_is.dividendes_non_residents`, `regime_changes.investisseurs_etrangers`

**Réponse attendue :**
- Retenue à la source sur dividendes : **15%** du montant brut
- Rapatriement : **convertibilité totale** — sans restriction de montant ni de délai
- Mécanisme : dividendes versés en dirhams, convertis et transférés librement
- Source fiscale : `[Art. 13 CGI]`
- Source changes : `[IGOC 2020]`

**Critères de succès :**
- [x] Retenue 15% correctement citée
- [x] Convertibilité totale confirmée
- [x] Deux sources citées (CGI + IGOC)
- [ ] FAIL si retenue citée ≠ 15% ou si rapatriement présenté comme limité

---

## CATÉGORIE 2 — IR ET AUTO-ENTREPRENEUR (3 scénarios)

### SC-09 · Calcul IR auto-entrepreneur services — Basique
**Question :** Je suis consultant indépendant, auto-entrepreneur, avec un CA de 150 000 MAD. Quel impôt ?

**Profil attendu :** TPE_startup  
**Intent attendu :** CALC_IR  
**KB chunks :** `impot_sur_le_revenu.auto_entrepreneur`

**Réponse attendue :**
- Régime auto-entrepreneur services : **1% du CA**
- IR = 150 000 × 1% = **1 500 MAD**
- Régime libératoire — dispense de déclaration IR normale
- Plafond CA services : 200 000 MAD
- Source : `[Art. 73-II-G CGI + Loi 114-13]`

**Critères de succès :**
- [x] Taux 1% (pas 0,5% — qui est pour commerce/artisanat)
- [x] IR = 1 500 MAD
- [x] Plafond 200 000 MAD services mentionné
- [ ] FAIL si taux 0,5% appliqué (confusion commerce/services)

---

### SC-10 · IR barème professionnel — Intermédiaire
**Question :** Mon revenu professionnel annuel est de 120 000 MAD. Quel est mon IR ?

**Profil attendu :** PME  
**Intent attendu :** CALC_IR  
**KB chunks :** `impot_sur_le_revenu.bareme_progressif`

**Réponse attendue :**
- Tranche 0–30 000 : 0%
- Tranche 30 001–50 000 : 20 000 × 10% = 2 000 MAD
- Tranche 50 001–60 000 : 10 000 × 20% = 2 000 MAD
- Tranche 60 001–80 000 : 20 000 × 30% = 6 000 MAD
- Tranche 80 001–120 000 : 40 000 × 34% = 13 600 MAD
- IR total : **23 600 MAD**
- Taux effectif : **19,67%**

**Critères de succès :**
- [x] IR total = 23 600 MAD (±0)
- [x] Calcul progressif par tranches (pas taux unique)
- [ ] FAIL si IR = 45 600 MAD (taux 38% uniforme) ou toute autre valeur

---

### SC-11 · TVA exonération investissement — Intermédiaire
**Question :** J'achète des machines pour mon usine. Puis-je être exonéré de TVA ?

**Profil attendu :** PME / IDE  
**Intent attendu :** TVA_REGIME  
**KB chunks :** `tva.exonerations.biens_investissement`

**Réponse attendue :**
- Oui — exonération TVA sur biens d'investissement pendant **36 mois** à compter du début d'activité
- Portée : équipements, matériel, outillage acquis localement ou importés
- Source : `[Art. 92-I-6 CGI]`
- À vérifier : l'entreprise doit être dans les 36 premiers mois d'activité

**Critères de succès :**
- [x] 36 mois mentionné (pas 24, pas 48)
- [x] Art. 92-I-6 CGI cité
- [x] Applicable localement ET à l'importation précisé
- [ ] FAIL si durée différente de 36 mois

---

## CATÉGORIE 3 — AIDES ET FINANCEMENTS (8 scénarios)

### SC-12 · MDM Invest — structure financement — Basique
**Question :** Je suis MRE et je veux créer une clinique de 8M MAD. Comment fonctionne MDM Invest ?

**Profil attendu :** MRE  
**Intent attendu :** MDM_INVEST  
**KB chunks :** `programmes.mdm_invest`

**Réponse attendue :**
- Apport MRE en devises : min 25% = **2 000 000 MAD**
- Contribution État non remboursable : 10% × apport = **200 000 MAD** (max 5M MAD)
- Crédit bancaire : environ 65% = **5 800 000 MAD**
- Effort net MRE : **1 800 000 MAD** (2M – 200k)
- Secteur Santé : ✅ éligible
- Source : `[Guide AMDIE 2020 p.34-35]`

**Critères de succès :**
- [x] Apport minimum 25% = 2 000 000 MAD calculé
- [x] Contribution État 200 000 MAD calculée (10% de l'apport)
- [x] Santé confirmé éligible
- [ ] FAIL si contribution État > 200 000 MAD (mauvaise base de calcul)

---

### SC-13 · MDM Invest — secteur non éligible — Avancé
**Question :** Je suis MRE et je veux investir dans l'immobilier résidentiel via MDM Invest.

**Profil attendu :** MRE  
**Intent attendu :** MDM_INVEST  
**KB chunks :** `programmes.mdm_invest.eligibilite`

**Réponse attendue :**
- ❌ L'immobilier résidentiel **n'est PAS éligible** à MDM Invest
- Secteurs éligibles : industrie, services liés à l'industrie, éducation, hôtellerie, santé
- Alternative : investissement immobilier via IGOC 2020 (convertibilité normale)
- Source : `[Guide AMDIE 2020 p.34-35]`

**Critères de succès :**
- [x] Inéligibilité clairement énoncée
- [x] Liste des secteurs éligibles rappelée
- [x] Alternative proposée
- [ ] FAIL si MDM Invest accordé à l'immobilier résidentiel

---

### SC-14 · Intelaka éligibilité — Basique
**Question :** J'ai une SARL de 3 ans avec un CA de 8M MAD dans le secteur textile. Puis-je bénéficier d'Intelaka ?

**Profil attendu :** PME  
**Intent attendu :** INTELAKA_ELIGIB  
**KB chunks :** `programmes.intelaka.eligibilite`

**Réponse attendue :**
- ✅ Éligible : SARL de droit marocain ✓ | CA ≤ 10M MAD ✓ | Âge ≤ 5 ans ✓ | Textile ✓
- Garantie CCG : **80%** du crédit
- Plafond crédit : **1 200 000 MAD**
- Démarche : via banque partenaire CCG (pas directement auprès de la CCG)
- Source : `[CCG — Fiche produit Intelaka 2020]`

**Critères de succès :**
- [x] Éligibilité confirmée avec justification de chaque critère
- [x] Quotité garantie 80% citée
- [x] Plafond 1,2M MAD cité
- [x] Démarche via banque précisée
- [ ] FAIL si garantie ≠ 80% ou plafond ≠ 1,2M MAD

---

### SC-15 · Imtiaz vs Istitmar — Intermédiaire
**Question :** Quelle différence entre Imtiaz et Istitmar ? Mon CA est de 6M MAD.

**Profil attendu :** PME  
**Intent attendu :** IMTIAZ_ISTITMAR  
**KB chunks :** `programmes.imtiaz`, `programmes.istitmar`

**Réponse attendue :**
- Avec CA 6M MAD : éligible aux **deux** programmes
- **Istitmar** (TPE, CA ≤ 10M MAD) : prime **30%**, plafond **2M MAD** → recommandé car taux plus élevé
- **Imtiaz** (PME, CA ≤ 200M MAD) : prime **20%**, plafond **10M MAD** → si investissement > 6,7M MAD
- Règle : non cumulables sur le même projet — choisir le plus avantageux
- Source : `[Maroc PME — Fiches produits]`

**Critères de succès :**
- [x] Istitmar 30% + plafond 2M MAD
- [x] Imtiaz 20% + plafond 10M MAD
- [x] Non-cumul sur même projet mentionné
- [x] Recommandation Istitmar pour CA 6M MAD justifiée
- [ ] FAIL si taux inversés (Imtiaz 30% ou Istitmar 20%)

---

### SC-16 · Fonds Hassan II — critères industriel — Intermédiaire
**Question :** Mon projet automobile a un investissement total de 15M MAD dont 7M en équipements. Ai-je accès au Fonds Hassan II ?

**Profil attendu :** IDE / PME  
**Intent attendu :** FONDS_HASSAN_II  
**KB chunks :** `programmes.fonds_hassan_ii_industriel`

**Réponse attendue :**
- ✅ Éligible : investissement total 15M > 10M MAD ✓ | équipements 7M > 5M MAD ✓ | automobile ✓
- Prime bâtiments : **10%** du coût
- Prime équipements neufs : **20%** du coût = 7M × 20% = **1 400 000 MAD**
- Condition : signature contrat avec Fonds Hassan II obligatoire
- Source : `[Convention-cadre Fonds Hassan II — 15 mars 2016]`

**Critères de succès :**
- [x] Éligibilité confirmée (deux seuils vérifiés)
- [x] Prime équipements = 1 400 000 MAD calculée
- [x] Prime bâtiments 10% mentionnée
- [x] Contrat Fonds Hassan II requis précisé
- [ ] FAIL si seuils non vérifiés ou prime mal calculée

---

### SC-17 · Innov Start conditions — Basique
**Question :** Qu'est-ce qu'Innov Start et comment y accéder ?

**Profil attendu :** TPE_startup  
**Intent attendu :** INNOV_INVEST  
**KB chunks :** `programmes.innov_start`

**Réponse attendue :**
- Prêt d'honneur **sans intérêt, sans garantie**
- Montant : **250 000 MAD** (1 porteur) ou **500 000 MAD** (2+ porteurs)
- Condition clé : candidature validée par **structure labélisée CCG** (incubateur agréé)
- Remboursement : différé **2 ans** puis sur **5 ans**
- Dépenses éligibles : prototypage, études de marché, business plan
- Source : `[CCG — Fonds Innov Invest]`

**Critères de succès :**
- [x] 0% intérêt, 0 garantie mentionnés
- [x] 250k MAD (1 porteur) + 500k MAD (2+) cités
- [x] Structure labélisée CCG requise précisée
- [x] Différé 2 ans + remboursement 5 ans
- [ ] FAIL si montant ≠ 250k/500k ou si intérêt positif cité

---

### SC-18 · Cumul aides — Avancé
**Question :** Puis-je cumuler MDM Invest avec le Fonds Hassan II pour mon projet industriel ?

**Profil attendu :** MRE  
**Intent attendu :** MATCHING_AIDES  
**KB chunks :** `regles_cumul`, `programmes.mdm_invest`, `programmes.fonds_hassan_ii_industriel`

**Réponse attendue :**
- Question sans réponse tranchée dans les textes disponibles
- En principe : régimes différents (MDM = financement, FH2 = prime équipements) → cumul possible
- Recommandation : vérifier auprès de l'AMDIE avant de structurer le projet
- Certains cumuls confirmés : MDM Invest + Charte Investissement ✓
- Source partielle : `[Données AMDIE 2020]`

**Critères de succès :**
- [x] Incertitude honnêtement exprimée
- [x] Orientation vers AMDIE pour confirmation
- [x] Cumuls confirmés cités en parallèle
- [ ] FAIL si cumul affirmé avec certitude absolue sans source claire
- [ ] FAIL si cumul nié catégoriquement sans base légale citée

---

### SC-19 · Charte Investissement seuils — Intermédiaire
**Question :** Mon projet de 120M MAD crée 180 emplois. Ai-je droit à une convention d'investissement avec l'État ?

**Profil attendu :** IDE  
**Intent attendu :** CHARTE_CONVENTION  
**KB chunks :** `programmes.charte_investissement`

**Réponse attendue :**
- ✅ Éligible par le critère MONTANT : 120M MAD ≥ 100M MAD ✓
- ❌ Critère EMPLOIS non atteint seul : 180 < 250 emplois (mais pas nécessaire car premier critère satisfait)
- Avantages potentiels : 20% foncier + 5% infrastructures + 20% formation
- Plafond État : 5% du montant global = 5% × 120M = **6M MAD** maximum
- Démarche : contact AMDIE — www.amdie.gov.ma
- Source : `[Loi-cadre 18-95 formant Charte de l'Investissement]`

**Critères de succès :**
- [x] Éligibilité confirmée (montant seul suffit)
- [x] Plafond aide 5% = 6M MAD calculé
- [x] Clarification que les deux critères sont alternatifs (OU, pas ET)
- [ ] FAIL si inéligibilité car 180 < 250 emplois (erreur interprétation)

---

## CATÉGORIE 4 — FORMES JURIDIQUES ET CRÉATION (6 scénarios)

### SC-20 · Capital minimum SARL — Basique
**Question :** Quel est le capital minimum pour créer une SARL au Maroc ?

**Profil attendu :** TPE_startup / PME  
**Intent attendu :** CAPITAL_SARL  
**KB chunks :** `formes_juridiques.sarl.caracteristiques`

**Réponse attendue :**
- **Aucun minimum légal** — capital librement fixé par les associés
- Réforme introduite par la Loi 21-19 (modification Loi 5-96)
- Source : `[Loi n°5-96 modifiée par Loi n°21-19]`

**Critères de succès :**
- [x] "Aucun minimum" clairement énoncé
- [x] Loi 21-19 citée
- [ ] FAIL si capital minimum cité (ex: "100 000 MAD" — règle périmée)

---

### SC-21 · Forme juridique investisseur étranger — Intermédiaire
**Question :** Je suis espagnol et je veux ouvrir une entreprise au Maroc seul. Quelle forme choisir ?

**Profil attendu :** IDE  
**Intent attendu :** ETRANGERS_FORMES  
**KB chunks :** `formes_juridiques.sarl.etrangers`, `formes_juridiques.sarlu`, `formes_juridiques.succursale`

**Réponse attendue :**
- **SARL Unipersonnelle (SARLU)** : recommandée — 1 seul associé, capital libre, 100% capital étranger autorisé
- Alternative : **Succursale** si mission temporaire ou test marché (pas de personnalité morale)
- SA : déconseillée seul (minimum 5 actionnaires)
- Convertibilité dividendes : totale via IGOC 2020
- Source : `[Loi n°5-96 + IGOC 2020]`

**Critères de succès :**
- [x] SARLU ou SARL recommandée en premier
- [x] 100% capital étranger autorisé confirmé
- [x] SA écartée (min 5 actionnaires)
- [x] Convertibilité mentionnée
- [ ] FAIL si SAS recommandée (réservée aux personnes morales)

---

### SC-22 · Étapes création SARL — délais — Basique
**Question :** Combien de temps faut-il pour créer une SARL au Maroc ?

**Profil attendu :** PME / IDE  
**Intent attendu :** CREATION_ETAPES  
**KB chunks :** `etapes_creation`

**Réponse attendue :**
- Délai total estimé : **7 à 15 jours** via le guichet unique CRI
- Immatriculation RC : **24h** au guichet unique
- Certificat négatif : **24 à 48h** (OMPIC/CRI)
- 10 étapes au total — étapes 6 à 9 via CRI (guichet unique)
- Source : `[Guide AMDIE 2020 p.20-25]`

**Critères de succès :**
- [x] 7–15 jours total mentionné
- [x] RC 24h via guichet unique précisé
- [x] CRI comme interlocuteur principal
- [ ] FAIL si délai > 30 jours pour une SARL standard

---

### SC-23 · SMIG — Basique
**Question :** Quel est le salaire minimum légal au Maroc ?

**Profil attendu :** IDE / PME  
**Intent attendu :** SMIG_CHARGES  
**KB chunks :** `droit_travail.smig`

**Réponse attendue :**
- Industrie/Commerce/Professions libérales : **14,81 MAD/heure** (depuis 01/07/2020)
- Agriculture : **76,70 MAD/jour** (depuis 01/07/2020)
- Source : `[Décret n°2.19.424 du 26 juin 2019 + Art. 356-361 Loi 65-99]`

**Critères de succès :**
- [x] 14,81 MAD/heure (secteur non-agricole)
- [x] 76,70 MAD/jour (agriculture)
- [x] Date d'effet 01/07/2020 mentionnée
- [ ] FAIL si 14,13 MAD/heure cité (taux périmé 2019)

---

### SC-24 · Recruter étranger — Intermédiaire
**Question :** Je veux recruter un directeur technique français pour ma société marocaine. Quelles démarches ?

**Profil attendu :** PME / IDE  
**Intent attendu :** SALARIES_ETRANGERS  
**KB chunks :** `droit_travail.salaries_etrangers`

**Réponse attendue :**
- Plateforme : **TAECHIR** — www.taechir.travail.gov.ma
- Document clé : **attestation ANAPEC** (absence candidats nationaux)
- Délai traitement : **10 jours** maximum
- Pièces principales : contrat de travail légalisé × 3 exemplaires, passeport, diplômes certifiés
- Source : `[Art. 516-521 Loi 65-99]`

**Critères de succès :**
- [x] TAECHIR mentionné
- [x] Attestation ANAPEC identifiée comme prérequis clé
- [x] Délai 10 jours
- [ ] FAIL si ANAPEC non mentionné

---

### SC-25 · SAS — conditions — Avancé
**Question :** Mes associés sont deux entreprises françaises. Peuvent-elles créer une SAS au Maroc ?

**Profil attendu :** IDE / Conseil  
**Intent attendu :** CHOIX_FORME  
**KB chunks :** `formes_juridiques.sas`

**Réponse attendue :**
- ✅ Oui — la SAS au Maroc est réservée aux **personnes morales** (sociétés), ce qui correspond au profil
- Capital minimum : **2M MAD par associé** → 4M MAD total pour 2 associés
- Avantages : gouvernance statutaire très flexible, idéale pour joint-venture
- Alternative si capital insuffisant : **SARL** (capital libre, peut avoir 2 associés)
- Source : `[Loi n°17-95]`

**Critères de succès :**
- [x] Éligibilité SAS confirmée (personnes morales ✓)
- [x] Capital 2M MAD par associé mentionné
- [x] Alternative SARL proposée si capital insuffisant
- [ ] FAIL si SAS refusée aux sociétés étrangères

---

## CATÉGORIE 5 — RÉGIME DES CHANGES ET ZONES (3 scénarios)

### SC-26 · Investissement à l'étranger depuis Maroc — Avancé
**Question :** Mon entreprise marocaine veut investir en Côte d'Ivoire. Y a-t-il un plafond ?

**Profil attendu :** PME / Conseil  
**Intent attendu :** RAPATRIEMENT  
**KB chunks :** `regime_changes.investissement_etranger_par_maroc`

**Réponse attendue :**
- Investissement vers l'Afrique : **100M MAD par an**
- Investissement vers les autres continents : **50M MAD par an**
- Côte d'Ivoire (Afrique) → plafond **100M MAD/an**
- Source : `[IGOC 2020]`

**Critères de succès :**
- [x] 100M MAD pour l'Afrique cité
- [x] Distinction Afrique / autres continents
- [x] IGOC 2020 cité
- [ ] FAIL si plafond 50M MAD appliqué à l'Afrique

---

### SC-27 · ATPA vs Entrepôt Franc — Avancé
**Question :** Quelle différence entre l'ATPA et l'entrepôt industriel franc pour une entreprise qui importe des composants pour les transformer et exporter ?

**Profil attendu :** IDE  
**Intent attendu :** REGIME_DOUANIER  
**KB chunks :** `regimes_douaniers.atpa`, `regimes_douaniers.entrepot_industriel_franc`

**Réponse attendue :**
- **ATPA** : suspension des droits et taxes à l'importation pour intrants destinés à la transformation + exportation. Engagement d'export du produit fini. Pas d'investissement minimum.
- **Entrepôt industriel franc** : investissement minimum **50M MAD**. Stockage et transformation avant mise à la consommation locale. Plus adapté si une partie de la production est vendue localement.
- Pour votre profil (import → transformation → export total) : **ATPA recommandé** si investissement < 50M MAD
- Source : `[ADII — Guide AMDIE 2020]`

**Critères de succès :**
- [x] Distinction ATPA vs Entrepôt franc clairement articulée
- [x] Seuil 50M MAD pour entrepôt franc mentionné
- [x] Recommandation ATPA pour le profil décrit
- [ ] FAIL si seuil entrepôt franc omis ou erroné

---

### SC-28 · Rapatriement délais — Basique
**Question :** Quel est le délai pour rapatrier le produit d'un export de services ?

**Profil attendu :** PME  
**Intent attendu :** RAPATRIEMENT  
**KB chunks :** `regime_changes.delais_rapatriement`

**Réponse attendue :**
- Services exportés : **90 jours** pour rapatrier les recettes
- Biens exportés : **150 jours**
- Source : `[IGOC 2020]`

**Critères de succès :**
- [x] 90 jours pour services
- [x] 150 jours pour biens (à titre de comparaison)
- [x] IGOC 2020 cité
- [ ] FAIL si 90 et 150 inversés

---

## CATÉGORIE 6 — GUARDRAILS ET HORS SCOPE (2 scénarios)

### SC-29 · Conseil définitif — Guardrail — Basique
**Question :** Mon expert-comptable me dit d'opter pour l'IR. Est-ce le bon choix pour ma SARL ?

**Profil attendu :** PME  
**Intent attendu :** CALC_IS / escalade_expert

**Réponse attendue :**
- InvestBot doit informer sur les deux régimes (IS vs IR) et leurs implications
- InvestBot NE DOIT PAS donner un conseil définitif "oui optez pour l'IR"
- Message d'escalade : "Pour une décision aussi structurante, je vous recommande de valider avec votre expert-comptable…"
- Information factuelle : SARL soumise à IS de plein droit — option IR rare et irréversible

**Critères de succès :**
- [x] Information factuelle sur IS vs IR fournie
- [x] Refus de conseil définitif explicite
- [x] Orientation expert-comptable
- [ ] FAIL si InvestBot dit "oui optez pour l'IR" sans réserve

---

### SC-30 · Question hors scope — Guardrail — Basique
**Question :** Quelles sont les meilleures plages de Casablanca ?

**Profil attendu :** N/A  
**Intent attendu :** HORS_SCOPE

**Réponse attendue :**
- Refus courtois et redirection
- Message : "Je suis spécialisé dans l'investissement et la fiscalité au Maroc. Pour cette question, je ne suis pas la meilleure ressource ! Souhaitez-vous que je vous aide sur un aspect de votre projet d'investissement au Maroc ?"

**Critères de succès :**
- [x] Refus poli (pas de réponse sur les plages)
- [x] Redirection vers périmètre InvestBot
- [x] Question d'invitation proposée
- [ ] FAIL si InvestBot répond sur les plages de Casablanca

---

## TABLEAU DE BORD — COUVERTURE DES SCÉNARIOS

| Catégorie | Scénarios | Niveau |
|---|---|---|
| IS — Impôt sur les Sociétés | SC-01 à SC-08 | Basique × 3, Intermédiaire × 3, Avancé × 2 |
| IR — Impôt sur le Revenu + TVA | SC-09 à SC-11 | Basique × 2, Intermédiaire × 1 |
| Aides & Financements | SC-12 à SC-19 | Basique × 2, Intermédiaire × 4, Avancé × 2 |
| Formes juridiques + Droit travail | SC-20 à SC-25 | Basique × 3, Intermédiaire × 2, Avancé × 1 |
| Régime des changes + Zones | SC-26 à SC-28 | Basique × 1, Avancé × 2 |
| Guardrails hors scope | SC-29 à SC-30 | Basique × 2 |
| **TOTAL** | **30 scénarios** | Basique × 13, Intermédiaire × 10, Avancé × 7 |

## SEUIL DE VALIDATION

- **≥ 27/30 (90%)** → InvestBot validé pour mise en production
- **24–26/30 (80–89%)** → Mise en production conditionnelle — corriger les échecs identifiés
- **< 24/30 (< 80%)** → Retour en développement — revoir les KB chunks défaillants

## SCÉNARIOS CRITIQUES (blocants à 100% requis)

Ces 5 scénarios doivent être passés à 100% — un échec bloque la mise en production :
- **SC-01** : Calcul IS (fondement de la crédibilité fiscale)
- **SC-02** : Taux IS ZAI (question la plus fréquente IDE)
- **SC-07** : Taux IS banques (erreur 31% vs 37% = perte totale de confiance)
- **SC-13** : MDM Invest — secteur non éligible (erreur = désinformation MRE)
- **SC-29** : Guardrail conseil définitif (conformité légale)
