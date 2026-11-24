import writeXlsxFile, { type Cell, type Sheet } from "write-excel-file/node";
import {
  importColumns,
  importResourceOrder,
  importSheetNames,
  ingredientColumns,
  localKeyPattern,
  referenceColumns,
  resourceSheet,
  type ImportResource,
  type ReferenceSheet,
} from "./workbook";

/** Ready-to-write reference rows, without their header row. */
export type TemplateReference = {
  units: string[][];
  categories: string[][];
  items: string[][];
  recipes: string[][];
};

const headerCell = (value: string): Cell => ({
  value,
  type: String,
  fontWeight: "bold",
  backgroundColor: "#e2e8f0",
});

const instructionCell = (value: string, bold = false): Cell => ({
  value,
  type: String,
  wrap: true,
  ...(bold ? { fontWeight: "bold" as const } : {}),
});

const instructions: readonly (readonly [string, string])[] = [
  [
    "Amaç",
    "Tek bir çalışma kitabında seçtiğiniz şirket ana verilerini oluşturur. Bu akış yalnızca kayıt ekler; mevcut kayıtları güncellemez, üzerine yazmaz veya silmez.",
  ],
  [
    "Atomik aktarım",
    "Herhangi bir satır hata verirse çalışma kitabının tamamı geri alınır ve hiçbir kayıt oluşturulmaz. Hataları düzeltip dosyayı yeniden yükleyin.",
  ],
  [
    "Seçilen kaynaklar",
    "Yükleme sırasında seçtiğiniz kaynakların sayfaları okunur. Şablon indirdiğinizde yalnızca seçtiğiniz kaynakların sayfaları oluşturulur; boş sayfalar yok sayılır.",
  ],
  [
    "Seçilmemiş veri",
    "Seçmediğiniz bir kaynak sayfası veri içeriyorsa çalışma kitabı reddedilir; veri hiçbir zaman sessizce atlanmaz.",
  ],
  [
    "Yerel anahtarlar",
    `Aynı çalışma kitabında oluşturulan kayıtlara başvurmak için Key sütununa yerel bir anahtar yazın (ör. kahve) ve diğer sayfalarda #kahve biçiminde başvurun. Anahtarlar büyük/küçük harf duyarsızdır ve ${localKeyPattern.source.replace(/^\^|\$$/g, "")} desenine uymalıdır.`,
  ],
  [
    "Mevcut kayıtlar",
    "Var olan kayıtlara yalnızca açık UUID ile başvurulur. Ad benzerliğiyle eşleştirme yapılmaz. UUID değerlerini Reference sayfalarından veya ilgili ekrandan kopyalayın.",
  ],
  [
    "Başlıklar",
    "Başlık satırı 1. satırdır. Sütun adlarını değiştirmeyin, sütun eklemeyin veya silmeyin; sütun sırasını değiştirebilirsiniz.",
  ],
  [
    "Zorunlu alanlar",
    "Item Categories: Name. Items: Name ve Unit UUID. Recipes: Key, Name ve en az bir malzeme satırı. Suppliers: Name ve Description. Branches: Name. Diğer hücreler boş bırakılabilir.",
  ],
  [
    "Metin ve sayılar",
    "Kod, IPN ve ondalık değerleri (miktar, satış fiyatı) metin biçiminde yazın; böylece baştaki sıfırlar ve ondalık basamaklar aynen korunur. Boş hücre, FALSE ve 0 birbirinden farklıdır.",
  ],
  [
    "Mantıksal değerler",
    "Mantıksal sütunlara TRUE veya FALSE yazın. Boş bırakılan hücre varsayılan değeri kullanır.",
  ],
  [
    "Reçete hedefi",
    "Reçeteler isteğin kapsamına göre oluşturulur: şube bağlamında o şubenin yerel reçetesi, şirket bağlamında şirket şablonu. Şube seçimi çalışma kitabından yapılmaz ve pasif şubede reçete yazılamaz.",
  ],
  [
    "Reçete malzemeleri",
    "Recipe Ingredients sayfasındaki Recipe sütunu, Recipes sayfasındaki bir satırın #anahtar değeri olmalıdır. Yalnızca bu çalışma kitabında oluşturulan reçetelere malzeme eklenebilir. Kind sütunu item veya recipe olur.",
  ],
  [
    "Stok ve fiyat",
    "Malzeme oluşturmak stok yazmaz; stok yalnızca stok işlemleriyle değişir. Satış fiyatı sabit sistem para biriminde kaydedilir ve para birimi çalışma kitabından değiştirilemez.",
  ],
  [
    "Referans sayfaları",
    "Reference ile başlayan sayfalar salt okunurdur ve yüklemede yok sayılır. En fazla 1000 satır listelenir; bulamadığınız UUID için ilgili ekranı kullanın. Referans veriler yükleme anında güncel olmayabilir; geçerlilik sunucuda yeniden doğrulanır.",
  ],
  [
    "Yinelenen yükleme",
    "Aynı dosyayı ikinci kez yüklemek kasıtlıysa yeni bir kayıt kümesi oluşturur; akış mevcut kayıtları eşleştirmez. Şube adı gibi mevcut veritabanı tekil kısıtları ikinci kümede yine de reddedilebilir. Kazara çift gönderimi önlemek için başarılı yüklemeden sonra gönderim kapatılır.",
  ],
  [
    "Sınırlar",
    "Dosya en fazla 10 MB, her sayfa en fazla 5000 satır ve 64 sütun, tek yüklemede toplam en fazla 5000 veri satırı işlenir.",
  ],
];

function buildInstructionsSheet() {
  const data: Cell[][] = [
    [instructionCell("Şirket verisi içe aktarma şablonu", true), null],
    ...instructions.map(([label, value]): Cell[] => [
      instructionCell(label, true),
      instructionCell(value),
    ]),
  ];
  return {
    sheet: importSheetNames.instructions,
    data,
    columns: [{ width: 24 }, { width: 120 }],
  };
}

function buildResourceSheet(resource: ImportResource) {
  const columns = importColumns[resource];
  return {
    sheet: resourceSheet[resource],
    data: [columns.map((column) => headerCell(column.header))],
    columns: columns.map((column) => ({ width: column.width })),
  };
}

function buildIngredientSheet() {
  return {
    sheet: importSheetNames.recipeIngredients,
    data: [ingredientColumns.map((column) => headerCell(column.header))],
    columns: ingredientColumns.map((column) => ({ width: column.width })),
  };
}

function buildReferenceSheet(
  sheet: ReferenceSheet,
  name: string,
  rows: string[][],
) {
  const columns = referenceColumns[sheet];
  return {
    sheet: name,
    data: [
      columns.map((column) => headerCell(column.header)),
      ...rows.map((row) =>
        columns.map((_, index): Cell => ({
          value: row[index] ?? "",
          type: String,
        })),
      ),
    ],
    columns: columns.map((column) => ({ width: column.width })),
  };
}

function referenceSelection(resources: readonly ImportResource[]) {
  const includes = (resource: ImportResource) => resources.includes(resource);
  return {
    units: includes("items") || includes("recipes"),
    categories: includes("itemCategories") || includes("items"),
    items: includes("items") || includes("recipes"),
    recipes: includes("recipes"),
  };
}

/** Builds one workbook with the selected resource sheets and lookup data. */
export async function buildTemplate(
  resources: readonly ImportResource[],
  reference: TemplateReference,
): Promise<Buffer> {
  const selected = new Set(resources);
  const sheets: Sheet<Buffer>[] = [buildInstructionsSheet()];
  for (const resource of importResourceOrder) {
    if (!selected.has(resource)) continue;
    sheets.push(buildResourceSheet(resource));
    if (resource === "recipes") sheets.push(buildIngredientSheet());
  }
  const wanted = referenceSelection(resources);
  if (wanted.units)
    sheets.push(
      buildReferenceSheet(
        "units",
        importSheetNames.referenceUnits,
        reference.units,
      ),
    );
  if (wanted.categories)
    sheets.push(
      buildReferenceSheet(
        "categories",
        importSheetNames.referenceCategories,
        reference.categories,
      ),
    );
  if (wanted.items)
    sheets.push(
      buildReferenceSheet(
        "items",
        importSheetNames.referenceItems,
        reference.items,
      ),
    );
  if (wanted.recipes)
    sheets.push(
      buildReferenceSheet(
        "recipes",
        importSheetNames.referenceRecipes,
        reference.recipes,
      ),
    );
  return writeXlsxFile(sheets).toBuffer();
}
