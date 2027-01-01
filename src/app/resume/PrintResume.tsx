'use client'

export default function PrintResume() {
  return <button className="cv-print" type="button" onClick={() => window.print()}>打印 / PDF</button>
}
