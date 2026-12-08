import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const sourcePath = new URL("../src/lib/hotel-enrichment.ts", import.meta.url);
const source = readFileSync(sourcePath, "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
  },
});

const moduleObj = { exports: {} };
const sandbox = {
  module: moduleObj,
  exports: moduleObj.exports,
  require: (specifier) => {
    if (specifier === "@/lib/api") return { apiClient: {} };
    throw new Error(`Unexpected import: ${specifier}`);
  },
};
vm.runInNewContext(outputText, sandbox, { filename: "hotel-enrichment.js" });
const { extractHotelImages, extractHotelDescription, extractHotelAmenities } =
  moduleObj.exports;

test("extractHotelImages prioritizes primary image then sort order, with fallback", () => {
  const urls = extractHotelImages({
    hinh_anh: [
      { duong_dan_anh: "https://ex/2.jpg", la_anh_chinh: false, thu_tu: 2 },
      { duong_dan_anh: "https://ex/main.jpg", la_anh_chinh: true, thu_tu: 5 },
      { duong_dan_anh: "https://ex/1.jpg", la_anh_chinh: false, thu_tu: 1 },
    ],
  });
  assert.deepEqual([...urls], ["https://ex/main.jpg", "https://ex/1.jpg", "https://ex/2.jpg"]);
  assert.equal(extractHotelImages({ hinh_anh: [] }, 1).length, 1);
});

test("extractHotelDescription and extractHotelAmenities extract real nested fields", () => {
  const detail = {
    thong_tin: [
      { loai_thong_tin: "Empty", noi_dung: "   " },
      { loai_thong_tin: "Giới thiệu chung", noi_dung: "  Resort 5 sao view biển  " },
    ],
    danh_muc_tien_ich: [
      {
        ten_danh_muc: "Nổi bật",
        chi_tiet_tien_nghi: [
          { ten_tien_ich: "Hồ bơi vô cực" },
          { ten_tien_ich: "Wi-Fi tốc độ cao" },
          { ten_tien_ich: "Hồ bơi vô cực" },
        ],
      },
    ],
  };
  assert.equal(extractHotelDescription(detail), "Resort 5 sao view biển");
  assert.deepEqual([...extractHotelAmenities(detail)], ["Hồ bơi vô cực", "Wi-Fi tốc độ cao"]);
});
