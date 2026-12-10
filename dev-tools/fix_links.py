import os, re

ROOT = r"C:\invdemo"

MAPPING = [
    ("Smart-Invest_abonnements_v2.html",           "smart_invest_abonnements_v2.html"),
    ("Smart-Invest_abonnements.html",               "smart_invest_abonnements_v2.html"),
    ("Smart-Invest_amdi_ide.html",                  "smart_invest_amdi_ide.html"),
    ("Smart-Invest_assistant.html",                 "smart_invest_assistant.html"),
    ("Smart-Invest_bilan_financier.html",           "smart_invest_bilan_financier.html"),
    ("Smart-Invest_charte_investissement.html",     "smart_invest_charte_investissement.html"),
    ("Smart-Invest_cnss_paie.html",                 "smart_invest_cnss_paie.html"),
    ("Smart-Invest_cockpit_management.html",        "smart_invest_cockpit_management.html"),
    ("Smart-Invest_contrats.html",                  "smart_invest_contrats.html"),
    ("Smart-Invest_couts_installation.html",        "smart_invest_couts_installation.html"),
    ("Smart-Invest_dashboard_projet.html",          "smart_invest_dashboard_projet.html"),
    ("Smart-Invest_esg_rse.html",                   "smart_invest_esg_rse.html"),
    ("Smart-Invest_forme_juridique.html",           "smart_invest_forme_juridique.html"),
    ("Smart-Invest_gis_foncier.html",               "smart_invest_gis_foncier.html"),
    ("Smart-Invest_guide_annexes_protection_ip.html","smart_invest_guide_annexes_protection_ip.html"),
    ("Smart-Invest_landing.html",                   "smart_invest_landing.html"),
    ("Smart-Invest_lean_sixsigma.html",             "smart_invest_lean_sixsigma.html"),
    ("Smart-Invest_login.html",                     "smart_invest_login.html"),
    ("Smart-Invest_matching_aides.html",            "smart_invest_matching_aides.html"),
    ("Smart-Invest_onboarding.html",                "smart_invest_onboarding.html"),
    ("Smart-Invest_portail.html",                   "smart_invest_portail.html"),
    ("Smart-Invest_pricing.html",                   "smart_invest_pricing.html"),
    ("Smart-Invest_rapports_b2b.html",              "smart_invest_rapports_b2b.html"),
    ("Smart-Invest_register_v2.html",               "smart_invest_register_v2.html"),
    ("Smart-Invest_simulateur_fiscal_v2.html",      "smart_invest_simulateur_fiscal_v2.html"),
    ("Smart-Invest_simulateur_fiscal.html",         "smart_invest_simulateur_fiscal.html"),
    ("Smart-Invest_stopgo.html",                    "smart_invest_stopgo.html"),
    ("Smart-Invest_tnb_2025.html",                  "smart_invest_tnb_2025.html"),
    ("Smart-Invest_tracker_cri.html",               "smart_invest_tracker_cri.html"),
    ("Smart-Invest_tva_avance.html",                "smart_invest_tva_avance.html"),
    ("Smart-Invest_v2_agent_ia.html",               "smart_invest_v2_agent_ia.html"),
    ("Smart-Invest_v2_donnees_live.html",           "smart_invest_v2_donnees_live.html"),
    ("Smart-Invest_v2_parcours_communaute.html",    "smart_invest_v2_parcours_communaute.html"),
    ("Smart-Invest_zones_economiques.html",         "smart_invest_zones_economiques.html"),
    ("investmaroc_abonnements_v2.html",             "smart_invest_abonnements_v2.html"),
    ("investmaroc_abonnements.html",                "smart_invest_abonnements_v2.html"),
    ("investmaroc_amdi_ide.html",                   "smart_invest_amdi_ide.html"),
    ("investmaroc_assistant.html",                  "smart_invest_assistant.html"),
    ("investmaroc_bilan_financier.html",            "smart_invest_bilan_financier.html"),
    ("investmaroc_charte_investissement.html",      "smart_invest_charte_investissement.html"),
    ("investmaroc_cnss_paie.html",                  "smart_invest_cnss_paie.html"),
    ("investmaroc_cockpit_management.html",         "smart_invest_cockpit_management.html"),
    ("investmaroc_contrats.html",                   "smart_invest_contrats.html"),
    ("investmaroc_couts_installation.html",         "smart_invest_couts_installation.html"),
    ("investmaroc_dashboard_projet.html",           "smart_invest_dashboard_projet.html"),
    ("investmaroc_esg_rse.html",                    "smart_invest_esg_rse.html"),
    ("investmaroc_forme_juridique.html",            "smart_invest_forme_juridique.html"),
    ("investmaroc_gis_foncier.html",                "smart_invest_gis_foncier.html"),
    ("investmaroc_landing.html",                    "smart_invest_landing.html"),
    ("investmaroc_lean_sixsigma.html",              "smart_invest_lean_sixsigma.html"),
    ("investmaroc_login.html",                      "smart_invest_login.html"),
    ("investmaroc_matching_aides.html",             "smart_invest_matching_aides.html"),
    ("investmaroc_onboarding.html",                 "smart_invest_onboarding.html"),
    ("investmaroc_portail.html",                    "smart_invest_portail.html"),
    ("investmaroc_pricing.html",                    "smart_invest_pricing.html"),
    ("investmaroc_rapports_b2b.html",               "smart_invest_rapports_b2b.html"),
    ("investmaroc_register_v2.html",                "smart_invest_register_v2.html"),
    ("investmaroc_simulateur_fiscal_v2.html",       "smart_invest_simulateur_fiscal_v2.html"),
    ("investmaroc_simulateur_fiscal.html",          "smart_invest_simulateur_fiscal.html"),
    ("investmaroc_stopgo.html",                     "smart_invest_stopgo.html"),
    ("investmaroc_tnb_2025.html",                   "smart_invest_tnb_2025.html"),
    ("investmaroc_tracker_cri.html",                "smart_invest_tracker_cri.html"),
    ("investmaroc_tva_avance.html",                 "smart_invest_tva_avance.html"),
    ("investmaroc_v2_agent_ia.html",                "smart_invest_v2_agent_ia.html"),
    ("investmaroc_v2_donnees_live.html",            "smart_invest_v2_donnees_live.html"),
    ("investmaroc_v2_parcours_communaute.html",     "smart_invest_v2_parcours_communaute.html"),
    ("investmaroc_zones_economiques.html",          "smart_invest_zones_economiques.html"),
    ("InvestMAROC_landing.html",                    "smart_invest_landing.html"),
    ("InvestMAROC_lean_sixsigma.html",              "smart_invest_lean_sixsigma.html"),
    ("../Smart-Invest_abonnements.html",            "smart_invest_abonnements_v2.html"),
    ("../Smart-Invest_assistant.html",              "smart_invest_assistant.html"),
    ("../Smart-Invest_landing.html",                "smart_invest_landing.html"),
    ("InvestMaroc_api_key",                         "Smart-Invest_api_key"),
    ("'Smart-Invest_api_key'",                      "'Smart-Invest_api_key'"),
]

# Deduplicate: keep first occurrence only (list preserves order, no dict key collision)
seen = set()
MAPPING_CLEAN = []
for old, new in MAPPING:
    if old not in seen and old != new:
        MAPPING_CLEAN.append((old, new))
        seen.add(old)

def process_dir(root):
    backup_dir = os.path.join(root, "_backup_avant_fix_links")
    os.makedirs(backup_dir, exist_ok=True)
    log_lines = []
    total_fixed = 0
    files_fixed = 0

    html_files = [f for f in os.listdir(root)
                  if f.endswith(".html") and os.path.isfile(os.path.join(root, f))]
    html_files.sort()

    print(f"\n{'='*55}")
    print(f"  Smart-Invest agency - Correction liens internes")
    print(f"{'='*55}")
    print(f"  Dossier  : {root}")
    print(f"  Fichiers : {len(html_files)} pages HTML")
    print(f"{'='*55}\n")

    for fname in html_files:
        fpath = os.path.join(root, fname)
        with open(fpath, "r", encoding="utf-8", errors="replace") as f:
            content = f.read()

        file_changes = 0
        file_log = []

        for old, new in MAPPING_CLEAN:
            count = content.count(old)
            if count > 0:
                content = content.replace(old, new)
                file_changes += count
                file_log.append(f"    [{count}x] '{old}' -> '{new}'")

        if file_changes > 0:
            import shutil
            shutil.copy2(fpath, os.path.join(backup_dir, fname))
            with open(fpath, "w", encoding="utf-8") as f:
                f.write(content)
            print(f"[OK] {fname} - {file_changes} remplacement(s)")
            for l in file_log:
                print(l)
            log_lines.append(f"[OK] {fname} - {file_changes} remplacement(s)")
            log_lines.extend(file_log)
            total_fixed += file_changes
            files_fixed += 1
        else:
            print(f"[--] {fname}")
            log_lines.append(f"[--] {fname}")

    from datetime import datetime
    log_lines.append("")
    log_lines.append(f"RESUME: {files_fixed} fichier(s) modifie(s), {total_fixed} remplacement(s) total")
    log_lines.append(f"Execute le: {datetime.now().strftime('%d/%m/%Y %H:%M:%S')}")

    log_path = os.path.join(root, "_fix_links_log.txt")
    with open(log_path, "w", encoding="utf-8") as f:
        f.write("\n".join(log_lines))

    print(f"\n{'='*55}")
    print(f"  RESUME")
    print(f"{'='*55}")
    print(f"  Fichiers traites  : {len(html_files)}")
    print(f"  Fichiers modifies : {files_fixed}")
    print(f"  Remplacements     : {total_fixed}")
    print(f"  Backup            : {backup_dir}")
    print(f"  Log               : {log_path}")
    print(f"{'='*55}\n")
    print("  Ouvrez smart_invest_landing.html pour verifier.")

if __name__ == "__main__":
    process_dir(ROOT)
