"""
Prepara as camadas temáticas vetoriais (GeoJSON) para o observatorio-croqui.

Pipeline por camada:
  1. lê o shapefile NACIONAL de origem;
  2. reprojeta para EPSG:4326;
  3. RECORTA pelos 249 municípios C5 (máscara = public/data/municipios_c5.geojson);
  4. mantém só as colunas úteis;
  5. simplifica levemente + reduz a precisão das coordenadas;
  6. escreve o GeoJSON enxuto em public/data/.

Assim o app só carrega o que está dentro da área de estudo. Imóveis rurais (CAR)
NÃO entram aqui — são lidos ao vivo do GeoServer do SICAR via WFS (lib/carWfs.ts).

Uso:  python scripts/prep_vector_layers.py
Requer: geopandas, shapely>=2

Para atualizar a cobertura no futuro, troque SRC_DIR / os "match" abaixo e rode
de novo — nada mais no app precisa mudar (a não ser nameProp/promoteId em
config/layers.ts se as colunas do novo dado forem diferentes).
"""

import glob
from pathlib import Path

import geopandas as gpd
from shapely import set_precision
from shapely.validation import make_valid

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "public" / "data"
MASK_FILE = OUT_DIR / "municipios_c5.geojson"

# Pasta com os shapefiles nacionais de origem.
SRC_DIR = Path(
    r"C:\Users\artur\OneDrive - academico.ifpb.edu.br\Takeout Academico\Drive\Phd\UFCG\MMA - Municipios SAB\R_project\data"
)

# match = trecho do nome do .shp; keep = colunas mantidas (1ª é o nome exibido).
JOBS = [
    {
        "match": "tis_poligonais",
        "out": "territorios_indigenas.geojson",
        "keep": ["terrai_cod", "terrai_nom", "etnia_nome", "municipio_", "uf_sigla", "superficie"],
    },
    {
        "match": "Assentamento",
        "out": "assentamentos.geojson",
        "keep": ["cd_sipra", "nome_proje", "municipio", "uf", "area_hecta", "num_famili"],
    },
    {
        "match": "Quilombolas",
        "out": "territorios_quilombolas.geojson",
        "keep": ["cd_quilomb", "nm_comunid", "nm_municip", "cd_uf", "nr_area_ha", "fase"],
    },
]

SIMPLIFY_TOL = 0.0001   # ~11 m
GRID = 1e-5             # ~1.1 m — snap das coordenadas (≤5 casas decimais)


def find_shp(match: str) -> Path:
    hits = [p for p in glob.glob(str(SRC_DIR / "*.shp")) if match.lower() in Path(p).name.lower()]
    if not hits:
        raise FileNotFoundError(f"Nenhum .shp casando '{match}' em {SRC_DIR}")
    return Path(hits[0])


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    print(f"Mascara: {MASK_FILE.name}")
    mask = gpd.read_file(MASK_FILE)
    mask = mask.set_crs(epsg=4326) if mask.crs is None else mask.to_crs(epsg=4326)

    for job in JOBS:
        src = find_shp(job["match"])
        out = OUT_DIR / job["out"]
        print(f"-> {src.name}")
        gdf = gpd.read_file(src)
        gdf = gdf.set_crs(epsg=4326) if gdf.crs is None else gdf.to_crs(epsg=4326)

        # Recorta pelos municípios C5.
        gdf = gpd.clip(gdf, mask)
        gdf = gdf[gdf.geom_type.isin(["Polygon", "MultiPolygon"])]

        # Mantém só as colunas pedidas (as que existirem) + geometria.
        keep = [c for c in job["keep"] if c in gdf.columns]
        gdf = gdf[keep + ["geometry"]]

        geom = gdf.geometry.simplify(SIMPLIFY_TOL, preserve_topology=True)
        geom = set_precision(geom, GRID)
        geom = geom.apply(lambda g: make_valid(g) if g and not g.is_valid else g)
        gdf = gdf.set_geometry(geom)
        gdf = gdf[~gdf.geometry.is_empty & gdf.geometry.notna()]
        gdf = gdf[gdf.geom_type.isin(["Polygon", "MultiPolygon"])]

        # Write via to_json (Python json) so accents stay valid UTF-8 — the
        # pyogrio GeoJSON writer mangles Latin-1 names into U+FFFD.
        out.write_text(gdf.to_json(ensure_ascii=False, drop_id=True), encoding="utf-8")
        mb = out.stat().st_size / 1_000_000
        print(f"   {out.name}: {len(gdf)} feicoes, {mb:.2f} MB  [{', '.join(keep)}]")


if __name__ == "__main__":
    main()
