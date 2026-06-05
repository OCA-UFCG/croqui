/**
 * observatorio-croqui — registro de exports em Google Sheets
 * ==========================================================
 *
 * COMO PUBLICAR (uma vez):
 *  1. Crie uma planilha no Google Sheets.
 *  2. Extensões → Apps Script. Apague o conteúdo e cole ESTE arquivo.
 *  3. (Opcional) Defina um TOKEN abaixo e o mesmo valor em
 *     NEXT_PUBLIC_EXPORT_TOKEN / config/exportSink.ts do app.
 *  4. Implantar → Nova implantação → tipo "App da Web":
 *        - Executar como: Eu
 *        - Quem tem acesso: Qualquer pessoa
 *     Copie a URL que termina em "/exec".
 *  5. Cole essa URL em config/exportSink.ts (EXPORT_WEBHOOK_URL) do app.
 *
 * reCAPTCHA (recomendado): em Configurações do projeto → Propriedades do script,
 * adicione  RECAPTCHA_SECRET = <chave SECRETA v2 checkbox>.  A Site Key (pública)
 * vai em RECAPTCHA_SITE_KEY no config/exportSink.ts. Sem o secret, a checagem é
 * pulada (grava normalmente). Ao mudar Propriedades/código, reimplante a versão.
 *
 * Cada export vira UMA NOVA ABA com os dados + a tabela de vértices, e uma
 * linha é adicionada na aba "Índice" (visão geral de todos os exports).
 *
 * Teste rápido: abra a URL /exec no navegador → deve responder "ok (GET)".
 */

var TOKEN = ""; // deixe "" para desligar a checagem; senão use o mesmo do app

function doGet() {
  return ContentService.createTextOutput("ok (GET)");
}

// Rode esta função UMA vez no editor (botão Run/▶) e conceda TODAS as permissões
// — inclui "Conectar a um serviço externo" (UrlFetchApp), necessária pro siteverify
// do reCAPTCHA. Sem isso a chamada falha e nada é gravado.
function authorize() {
  PropertiesService.getScriptProperties().getProperty("RECAPTCHA_SECRET");
  SpreadsheetApp.getActiveSpreadsheet();
  UrlFetchApp.fetch("https://www.google.com/recaptcha/api/siteverify?secret=x&response=x");
  Logger.log("Autorizado com sucesso.");
}

function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    if (TOKEN && data.token !== TOKEN) {
      return ContentService.createTextOutput("forbidden");
    }

    // reCAPTCHA (opcional): se RECAPTCHA_SECRET estiver nas Propriedades do script,
    // exige um token válido verificado no Google antes de gravar.
    var secret = PropertiesService.getScriptProperties().getProperty("RECAPTCHA_SECRET");
    if (secret) {
      var rc = data.recaptcha || "";
      if (!rc) { Logger.log("reCAPTCHA ausente no payload"); return ContentService.createTextOutput("forbidden: no recaptcha"); }
      var verify = UrlFetchApp.fetch("https://www.google.com/recaptcha/api/siteverify", {
        method: "post",
        payload: { secret: secret, response: rc },
        muteHttpExceptions: true,
      });
      var vr = JSON.parse(verify.getContentText());
      Logger.log("siteverify: " + verify.getContentText());
      if (!vr.success) return ContentService.createTextOutput("forbidden: recaptcha failed");
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var tz = ss.getSpreadsheetTimeZone();
    var when = new Date();
    var stamp = Utilities.formatDate(when, tz, "yyyy-MM-dd HH:mm");

    // ── Índice (visão geral) ────────────────────────────────────────────────
    var idx = ss.getSheetByName("Índice");
    if (!idx) {
      idx = ss.insertSheet("Índice", 0);
      idx.appendRow([
        "Data/hora", "Nome", "Instituição", "E-mail",
        "Área (ha)", "Perímetro (km)", "Polígonos",
        "Municípios", "Observações", "Aba",
      ]);
      idx.setFrozenRows(1);
    }

    // ── Nova aba para este export ────────────────────────────────────────────
    var base = (stamp + (data.nome ? " " + data.nome : "")).substring(0, 90);
    base = base.replace(/[\[\]\*\/\\\?:]/g, " ");
    var name = base, k = 1;
    while (ss.getSheetByName(name)) { name = base + " (" + (++k) + ")"; }
    var sh = ss.insertSheet(name);

    var rows = [];
    rows.push(["Croqui de Análise", Utilities.formatDate(when, tz, "dd/MM/yyyy HH:mm")]);
    rows.push(["Nome", data.nome || ""]);
    rows.push(["Instituição", data.instituicao || ""]);
    rows.push(["E-mail", data.email || ""]);
    rows.push(["Observações", data.observacoes || ""]);
    rows.push([]);
    rows.push(["Área total (ha)", data.areaHa]);
    rows.push(["Perímetro (km)", data.perimetroKm]);
    rows.push(["Polígonos", data.poligonos]);
    rows.push(["Vértices", data.vertices]);
    rows.push(["Centroide (lat, lon)", data.centroideLat + ", " + data.centroideLon]);
    rows.push([]);

    rows.push(["Municípios cruzados", "UF", "Área (ha)", "%"]);
    (data.municipios || []).forEach(function (m) {
      rows.push([m.nome, m.uf, m.areaHa, m.pct]);
    });
    if (data.outsideAreaHa) rows.push(["Fora dos C5", "", data.outsideAreaHa, data.outsidePct]);
    rows.push([]);

    if ((data.layers || []).length) {
      rows.push(["Cruzamentos", "Feições", "Área (ha)", "%"]);
      data.layers.forEach(function (l) {
        rows.push([l.nome, l.featureCount, l.areaHa, l.pct]);
      });
      rows.push([]);
    }

    // Vértices por polígono
    var fc = data.geojson;
    if (fc && fc.features) {
      fc.features.forEach(function (f, i) {
        rows.push(["Polígono " + (i + 1) + " — vértices"]);
        rows.push(["#", "Latitude", "Longitude"]);
        var ring = (f.geometry && f.geometry.coordinates && f.geometry.coordinates[0]) || [];
        var pts = ring.slice();
        if (pts.length > 1 &&
            pts[0][0] === pts[pts.length - 1][0] &&
            pts[0][1] === pts[pts.length - 1][1]) {
          pts.pop();
        }
        pts.forEach(function (p, j) { rows.push([j + 1, p[1], p[0]]); });
        rows.push([]);
      });
    }

    rows.push(["GeoJSON (para reimportar)"]);
    rows.push([JSON.stringify(fc)]);

    // Escreve tudo de uma vez (rápido). Normaliza o nº de colunas.
    var cols = 1;
    rows.forEach(function (r) { if (r.length > cols) cols = r.length; });
    rows = rows.map(function (r) {
      while (r.length < cols) r.push("");
      return r;
    });
    sh.getRange(1, 1, rows.length, cols).setValues(rows);
    sh.setColumnWidth(1, 220);

    idx.appendRow([
      when, data.nome || "", data.instituicao || "", data.email || "",
      data.areaHa, data.perimetroKm, data.poligonos,
      (data.municipios || []).map(function (m) { return m.nome; }).join(", "),
      data.observacoes || "", name,
    ]);

    return ContentService.createTextOutput("ok");
  } catch (err) {
    Logger.log("ERRO doPost: " + err);
    return ContentService.createTextOutput("error: " + err);
  }
}
