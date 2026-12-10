// A report inside the dashboard prints on its own: this hides the menu and top bar on paper.
export function PrintFrame({ landscape = false }: { landscape?: boolean }) {
  return (
    <style>{`
      @page { size: A4 ${landscape ? "landscape" : "portrait"}; margin: 10mm; }
      @media print {
        aside, header { display: none !important; }
        main { max-width: none !important; padding: 0 !important; }
        .overflow-x-auto { overflow: visible !important; }
      }
    `}</style>
  );
}
