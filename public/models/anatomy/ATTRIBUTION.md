# Anatomical 3D Asset Attribution & Provenance

The 3D human anatomy meshes in `public/models/anatomy/*.glb` and structure metadata in `public/models/anatomy/catalog.json` are adapted from:

- **BodyParts3D**, © The Database Center for Life Science (DBCLS), Japan — distributed under Creative Commons Attribution-ShareAlike 2.1 Japan (`CC BY-SA 2.1 JP`, https://creativecommons.org/licenses/by-sa/2.1/jp/). Original dataset: https://lifesciencedb.jp/bp3d/
- **Layered Human Anatomy (`niuxito/human-body`)**, by Alexis Parrón (2026) — adapted meshes and English/Spanish anatomical cards distributed under Creative Commons Attribution-ShareAlike 4.0 International (`CC BY-SA 4.0`, https://creativecommons.org/licenses/by-sa/4.0/). Source: https://github.com/niuxito/human-body

## Modifications Made for MEDNEXUS

1. Decoded base64-wrapped meshoptimizer `.glb` binaries (`models/*.js`) into standalone binary `.glb` files (`public/models/anatomy/<system>.glb`) mapped to MEDNEXUS system identifiers.
2. Remodeled `integumentary.glb` (`FMA7163`): removed hair appendages (`FMA70751`, `FMA70754`, `FMA71098`) and smoothed/neutralized the anterior pelvic geometry into a continuous, non-sexualized medical education mannequin surface.
3. Extracted the English system, concept, and part mappings into `public/models/anatomy/catalog.json`.
4. Applied MEDNEXUS React Three Fiber material tuning, coordinate centering, lazy per-system loading, and selection/isolation/hide interactions.

Under `CC BY-SA 4.0`, these adapted 3D anatomy assets and descriptive cards remain licensed under **CC BY-SA 4.0**.

## Documented Anatomical Scope & Limitations

- Single adult male reference model (934 meshes across 557 anatomical concepts and 11 body systems).
- Upstream documented omissions: does not include the spinal cord, peripheral nerves, thyroid gland, tongue, larynx (except thyroid cartilage), lymphatic vessels, or most limb vessels.
- For educational and research visualization only; not clinically validated for diagnosis or surgical planning.
