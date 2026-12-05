import {
  AlignmentType, Document, Footer, ImageRun, Packer, Paragraph, TabStopType, TextRun
} from "docx";
import {
  ORG, LETTER_NO, TXT, placeList, signerLines, thaiDate, thaiDateFull, thaiTime
} from "./notice";
import type { GeneralData, LineData, NoticeKind } from "./notice";

/** สร้างไฟล์ Word (.docx) ของประกาศ/หนังสือ จากข้อมูลที่กรอก (ฟอนต์ TH SarabunPSK 16 ตามต้นฉบับ กฟภ.) */
const FONT = "TH SarabunPSK";
const SZ = 32; // 16pt
const LOGO_W = 130, LOGO_H = 109; // px (353x296 ย่อ)

const run = (text: string, o: { bold?: boolean; size?: number } = {}) =>
  new TextRun({ text, font: FONT, size: o.size ?? SZ, bold: o.bold });

async function loadLogo(): Promise<Uint8Array | null> {
  try {
    const r = await fetch("/notice-logo.png");
    if (!r.ok) return null;
    return new Uint8Array(await r.arrayBuffer());
  } catch { return null; }
}

function logoPara(data: Uint8Array | null, center: boolean) {
  return new Paragraph({
    alignment: center ? AlignmentType.CENTER : AlignmentType.LEFT,
    spacing: { after: 120 },
    children: data
      ? [new ImageRun({ type: "png", data, transformation: { width: LOGO_W, height: LOGO_H } })]
      : [run(" ")]
  });
}

const footer = () => new Footer({
  children: TXT.footer.map(t => new Paragraph({ spacing: { after: 0 }, children: [run(t, { size: 16 })] }))
});

const body = (text: string, after = 120) => new Paragraph({
  alignment: AlignmentType.THAI_DISTRIBUTE, indent: { firstLine: 720 }, spacing: { after }, children: [run(text)]
});

function sigParas(s: { name: string; position: string }, spaced = false) {
  const l = signerLines(s, spaced);
  const out: Paragraph[] = [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 480, after: 0 }, children: [run(l.name)] })];
  l.position.forEach(p => out.push(new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 0 }, children: [run(p)] })));
  return out;
}

function generalDoc(d: GeneralData, logo: Uint8Array | null): Document {
  const periods: Paragraph[] = [];
  d.periods.forEach(p => {
    periods.push(new Paragraph({
      alignment: AlignmentType.THAI_DISTRIBUTE, spacing: { before: 120, after: 0 },
      children: [run(`${thaiDateFull(p.date)} ช่วงที่ดับไฟเวลา ${thaiTime(p.start)} – ${thaiTime(p.end)} น.`, { bold: true })]
    }));
    periods.push(new Paragraph({ spacing: { after: 0 }, children: [run(TXT.genAreaHead, { bold: true })] }));
    const items = placeList(p.places);
    (items.length ? items : ["........"]).forEach((it, i, arr) => periods.push(new Paragraph({
      spacing: { after: i === arr.length - 1 ? 120 : 0 }, indent: { left: 720, hanging: 360 },
      children: [run("-   " + it)]
    })));
  });
  return new Document({
    creator: ORG, title: TXT.genTitle,
    styles: { default: { document: { run: { font: FONT, size: SZ } } } },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, right: 1440, bottom: 1440, left: 1440, footer: 500 } } },
      footers: { default: footer() },
      children: [
        logoPara(logo, true),
        new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 0 }, children: [run(TXT.genTitle, { bold: true })] }),
        new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 0 }, children: [run("เรื่อง", { bold: true }), run("    " + TXT.subject, { bold: true })] }),
        new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 240 }, children: [run("................................", { bold: true })] }),
        body(TXT.genIntroA + d.area.trim() + TXT.genIntroB, 120),
        ...periods,
        body(TXT.genBody, 120),
        body(TXT.genEnd, 120),
        new Paragraph({ spacing: { before: 120, after: 0 }, indent: { left: 2160 }, children: [run(TXT.genDate(d.announceDate))] }),
        ...sigParas(d.signer)
      ]
    }]
  });
}

function lineDoc(d: LineData, logo: Uint8Array | null): Document {
  const tab = [{ type: TabStopType.LEFT, position: 4500 }];
  return new Document({
    creator: ORG, title: TXT.letterSubject,
    styles: { default: { document: { run: { font: FONT, size: SZ } } } },
    sections: [{
      properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1440, right: 1275, bottom: 1440, left: 1440, footer: 500 } } },
      footers: { default: footer() },
      children: [
        logoPara(logo, false),
        new Paragraph({ tabStops: tab, spacing: { after: 0 }, children: [run(`ที่  ${LETTER_NO}`), run("\t" + TXT.letterAddr[0])] }),
        new Paragraph({ tabStops: tab, spacing: { after: 0 }, children: [run("\t" + TXT.letterAddr[1])] }),
        new Paragraph({ tabStops: tab, spacing: { after: 120 }, children: [run("\t" + TXT.letterAddr[2])] }),
        new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 240 }, children: [run(thaiDate(d.letterDate))] }),
        new Paragraph({ spacing: { after: 120 }, children: [run("เรื่อง    " + TXT.letterSubject)] }),
        new Paragraph({ tabStops: [{ type: TabStopType.LEFT, position: 720 }], spacing: { after: 240 }, children: [run("เรียน\t" + d.to.trim())] }),
        body(TXT.letterLead + TXT.letterVar(d), 60),
        body(TXT.letterBody, 240),
        body(TXT.letterEnd, 240),
        new Paragraph({ alignment: AlignmentType.CENTER, spacing: { before: 120, after: 0 }, children: [run(TXT.letterRegards)] }),
        ...sigParas(d.signer, true)
      ]
    }]
  });
}

export async function buildNoticeDocx(kind: NoticeKind, data: GeneralData | LineData): Promise<Blob> {
  const logo = await loadLogo();
  const doc = kind === "general" ? generalDoc(data as GeneralData, logo) : lineDoc(data as LineData, logo);
  return Packer.toBlob(doc);
}
