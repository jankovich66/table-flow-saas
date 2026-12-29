/**
 * Štampa samo dati deo stranice: kopija ide direktno u body, a ostatak se
 * sakriva. `page` dobija kopiju da bi po potrebi izmerio visinu papira.
 */
export function printSheet(
  content: HTMLElement,
  width: string,
  page: (sheet: HTMLElement) => string,
): void {
  const sheet = document.createElement('div');
  sheet.className = 'print-sheet';
  sheet.style.width = width;
  sheet.append(content.cloneNode(true));
  document.body.append(sheet);
  const style = document.createElement('style');
  style.textContent = `@page { ${page(sheet)} }`;
  document.head.append(style);
  document.body.classList.add('printing-sheet');
  const cleanUp = () => {
    sheet.remove();
    style.remove();
    document.body.classList.remove('printing-sheet');
  };
  window.addEventListener('afterprint', cleanUp, { once: true });
  window.print();
}
