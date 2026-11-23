import React from 'react';

interface PrintSheetPortalProps {
  sheetDataUrls: string[];
  copyCount: number;
}

/**
 * Rendered outside interactive UI, hidden on screen and displayed exclusively
 * during window.print() with exact @page { size: 4in 6in; margin: 0; }.
 */
export const PrintSheetPortal: React.FC<PrintSheetPortalProps> = ({
  sheetDataUrls,
  copyCount,
}) => {
  if (sheetDataUrls.length === 0) return null;

  const pages: string[] = [];
  for (let c = 0; c < Math.max(1, copyCount); c++) {
    for (const url of sheetDataUrls) {
      pages.push(url);
    }
  }

  return (
    <div className="print-only-root" aria-hidden="true">
      {pages.map((url, idx) => (
        <div key={idx} className="print-page-4r">
          <img src={url} alt={`Lembar Cetak 4R ${idx + 1}`} referrerPolicy="no-referrer" />
        </div>
      ))}
    </div>
  );
};
