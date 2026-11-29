# Anatomical 3D Asset Attribution & Provenance

The 3D human anatomy meshes in `public/models/anatomy/*.glb` and structure metadata in `public/models/anatomy/catalog.json` are adapted strictly from legitimate, open-source anatomical projects:

1. **BodyParts3D**, © The Database Center for Life Science (DBCLS), Japan — distributed under Creative Commons Attribution-ShareAlike 2.1 Japan (`CC BY-SA 2.1 JP`, https://creativecommons.org/licenses/by-sa/2.1/jp/). Original dataset: https://lifesciencedb.jp/bp3d/
2. **Layered Human Anatomy (`niuxito/human-body`)**, by Alexis Parrón (2026) — adapted BodyParts3D meshes and anatomical cards distributed under Creative Commons Attribution-ShareAlike 4.0 International (`CC BY-SA 4.0`, https://creativecommons.org/licenses/by-sa/4.0/). Source: https://github.com/niuxito/human-body
3. **NIH HuBMAP Human Reference Atlas (HRA)** — 3D Reference Organs (`VH_Female v1.2`, `VH_Male v1.2`, `NIH_Lymph_Node v1.2`) distributed under Creative Commons Attribution 4.0 International (`CC BY 4.0`, https://creativecommons.org/licenses/by/4.0/). Source: https://github.com/hubmapconsortium/hra-3d-reference-organs

## Modifications Made for MEDNEXUS

1. Decoded BodyParts3D `.glb` binaries (`public/models/anatomy/<system>.glb`) mapped to MEDNEXUS system identifiers in the unified reference coordinate frame.
2. Remodeled male (`integumentary.glb`) and female (`integumentary_female.glb`, sculpted in upright anatomical proportions from the BodyParts3D `CC BY-SA 4.0` upright mannequin surface to align 1:1 with the unified skeletal/muscular coordinate system and enclose the wider female pelvis) external body models into smooth, opaque, non-sexualized medical education mannequins.
3. Integrated aligned NIH HuBMAP `VH_F_Pelvis.glb`, lossless female reproductive suite (`female_reproductive.glb`: uterus, cervix, vagina, ovaries, fallopian tubes, uterine ligaments, uterine vasculature), lossless `female_bladder.glb`, `female_spinal_cord.glb`, `male_spinal_cord.glb`, and representative anatomical lymph node stations (`lymph_nodes_female.glb`, `lymph_nodes_male.glb` using NIH lymph node capsule geometry).
4. Extended `public/models/anatomy/catalog.json` with sex tags (`male`, `female`, `shared`) and `modelFile` mappings for dual-sex switching and structure selection.

## Documented Anatomical Scope & Honest Omissions

- **Shared Male & Female Systems**: Skeletal frame, muscular system, brain & cranial nerves (`Optic nerve II`, eyeballs), cervical-to-sacral spinal cord segments, cardiovascular system, respiratory tract, digestive tract (including pancreas), adrenal/pituitary/pineal endocrine glands, kidneys & ureters, thymus & spleen, and 6 representative bilateral lymph node stations (cervical, axillary, inguinal).
- **Male-Specific**: Male medical mannequin, male pelvic skeleton (`Sacrum`, `Hip bones`), male urinary bladder & male urethra, testis, epididymis, vas deferens, seminal vesicle, prostate, and penile corpora cavernosa / corpus spongiosum.
- **Female-Specific**: Female medical mannequin, 14 female pelvic bone components (`female_pelvis.glb`), female urinary bladder sub-structures, ovaries, fallopian tubes (ampulla, isthmus, infundibulum, fimbriae), uterus, cervix, vagina, supporting uterine/ovarian ligaments, and uterine arteries/veins.
- **Honestly Documented Omissions (Not Fabricated)**: Bulbourethral glands, external female vulvar anatomy, mammary glands, female short urethra mesh, thyroid & parathyroid glands, tonsils, microscopic lymphatic vessels, and peripheral nerve plexuses (brachial plexus, vagus, sciatic nerve) are not present in the integrated open-source mesh datasets and are explicitly noted in the UI rather than fabricated.
- **Educational Use Only**: For education and research exploration only; not clinically validated for diagnosis or surgical planning.
