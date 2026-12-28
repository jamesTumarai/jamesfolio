<div align="center">

<img src="public/icons/icon-192.png" alt="Jamesfolio" width="88" height="88" />

# Jamesfolio

**พอร์ตการลงทุนและวางแผนภาษีส่วนตัว — ทำงานในเบราว์เซอร์ของคุณ 100%**

ไม่มีเซิร์ฟเวอร์ · ไม่มีบัญชีผู้ใช้ · ข้อมูลอยู่บนเครื่องของคุณเท่านั้น · รองรับ PWA ใช้งานออฟไลน์ได้

<sub>A local-only portfolio tracker, DCA planner, Risk X-Ray studio, and Thai foreign-income tax estimator for Dime! statements and multi-broker CSVs.</sub>

</div>

> [!IMPORTANT]
> Jamesfolio **ไม่มีส่วนเกี่ยวข้อง**กับ บริษัทหลักทรัพย์ เคเคพี ไดม์ จำกัด (Dime!) และ**ไม่ใช่คำแนะนำทางภาษีหรือการลงทุน**

---

## ฟีเจอร์หลัก

- **นำเข้าเอกสาร & บันทึกเอง:** ลากวางไฟล์ PDF, `.mbox`, `.eml` จาก Dime! หรือจดรายการเองและนำเข้า CSV จากโบรกอื่น (IBKR, Webull, InnovestX, Streaming)
- **ภาพรวมพอร์ต & กราฟเชิงลึก:** ต้นทุน FIFO / ถัวเฉลี่ย, รองรับหุ้นแตกพาร์อัตโนมัติ, จัดกลุ่ม/กรอง US Options, Treemap, Donut, Heatmap, Sankey และอีกกว่า 20 วิดเจ็ต
- **เครื่องมือวางแผนครบชุด:**
  - **Holdings Studio:** แผนที่พอร์ต (Treemap), โดนัทสัดส่วน, เปรียบเทียบต้นทุน/มูลค่าตลาด และเจาะลึกหุ้นรายตัว
  - **Risk X-Ray:** เรดาร์ความแข็งแกร่ง 5 มิติ, ตารางจำลองวิกฤต 2 มิติ (ตลาดหุ้น × ค่าเงินบาท) และเส้นความอ่อนไหวค่าเงิน
  - **DCA & Rebalance:** คำนวณยอดซื้อปรับสมดุลพอร์ตทั้งแบบซื้อเพิ่มอย่างเดียวและปรับเต็มรูปแบบ
  - **Sell Simulator, Compounding Goals, Monthly Digest, Dividends Snowball, Watchlist, Net Worth & Recap Studio**
- **ภาษีหุ้นต่างประเทศ (2567–2569):** ประมาณการภาษีเงินได้จากต่างประเทศ, เทียบ FIFO vs HIFO, ตรวจเทียบเอกสารอัตโนมัติ และส่งออกชุดเอกสาร PDF / Excel
- **ความเป็นส่วนตัวสูงสุด:** ทำงานบนเครื่องทั้งหมด (IndexedDB), เข้ารหัส AES-GCM ได้, โหมดซ่อนตัวเลข (Mask Mode) และสำรอง/กู้คืนไฟล์ได้ตลอดเวลา

## การรันพัฒนาบนเครื่อง

```bash
npm install
npm run dev
```

## การ Build และทดสอบ

```bash
npm run lint
npm run typecheck
npm test
npm run build
```

## License

MIT
