import { LETTER_NO, TXT, placeList, signerLines, thaiDate, thaiDateFull, thaiTime } from "@/lib/notice";
import type { GeneralData, LineData, NoticeKind } from "@/lib/notice";

/** กระดาษ A4 ของประกาศ/หนังสือ ใช้ทั้งตัวอย่างในหน้าจอ (hl = ไฮไลต์ช่องที่เปลี่ยนตามงาน) และพิมพ์/PDF */
type Props = { kind: NoticeKind; data: GeneralData | LineData; hl?: boolean };

function Hl({ on, children }: { on?: boolean; children: React.ReactNode }) {
  return on ? <span className="np-hl">{children}</span> : <>{children}</>;
}

function Signature({ s, hl }: { s: { name: string; position: string }; hl?: boolean }) {
  const l = signerLines(s);
  return (
    <p className="np-sign"><Hl on={hl}>{l.name}</Hl>{l.position.map((p, i) => <span key={i}><br /><Hl on={hl}>{p}</Hl></span>)}</p>
  );
}

export function NoticePaper({ kind, data, hl }: Props) {
  /* eslint-disable-next-line @next/next/no-img-element */
  const logo = (cls: string) => <img className={cls} src="/notice-logo.png" alt="การไฟฟ้าส่วนภูมิภาค" />;
  const foot = <div className="np-foot">{TXT.footer.map((t, i) => <div key={i}>{t}</div>)}</div>;

  if (kind === "general") {
    const d = data as GeneralData;
    return (
      <div className="notice-paper">
        <div className="np-main">
          {logo("np-logo np-logo-c")}
          <p className="np-c np-b">{TXT.genTitle}</p>
          <p className="np-c np-b">เรื่อง &nbsp; {TXT.subject}</p>
          <p className="np-c np-b np-gap">................................</p>
          <p className="np-ind">{TXT.genIntroA}<Hl on={hl}>{d.area.trim() || "........"}</Hl>{TXT.genIntroB}</p>
          {d.periods.map((p, i) => {
            const items = placeList(p.places);
            return (
              <div key={i} className="np-period">
                <p className="np-b"><Hl on={hl}>{thaiDateFull(p.date)} ช่วงที่ดับไฟเวลา {thaiTime(p.start)} – {thaiTime(p.end)} น.</Hl><br />{TXT.genAreaHead}</p>
                <ul className="np-list">{(items.length ? items : ["........"]).map((it, j) => <li key={j}><Hl on={hl}>{it}</Hl></li>)}</ul>
              </div>
            );
          })}
          <p className="np-ind">{TXT.genBody}</p>
          <p className="np-ind">{TXT.genEnd}</p>
          <p className="np-date">ประกาศ ณ วันที่ <Hl on={hl}>{thaiDate(d.announceDate)}</Hl></p>
          <Signature s={d.signer} hl={hl} />
        </div>
        {foot}
      </div>
    );
  }

  const d = data as LineData;
  return (
    <div className="notice-paper">
      <div className="np-main">
        {logo("np-logo")}
        <div className="np-addr">
          <div>ที่ &nbsp;{LETTER_NO}</div>
          <div>{TXT.letterAddr.map((t, i) => <div key={i}>{t}</div>)}</div>
        </div>
        <p className="np-c np-gap"><Hl on={hl}>{thaiDate(d.letterDate)}</Hl></p>
        <p><b>เรื่อง</b> &nbsp;&nbsp; {TXT.letterSubject}</p>
        <p><b>เรียน</b> &nbsp;&nbsp; <Hl on={hl}>{d.to.trim() || "........"}</Hl></p>
        <p className="np-ind">{TXT.letterLead}<Hl on={hl}>{TXT.letterVar(d)}</Hl></p>
        <p className="np-ind">{TXT.letterBody}</p>
        <p className="np-ind">{TXT.letterEnd}</p>
        <p className="np-c np-regards">{TXT.letterRegards}</p>
        <Signature s={d.signer} hl={hl} />
      </div>
      {foot}
    </div>
  );
}
