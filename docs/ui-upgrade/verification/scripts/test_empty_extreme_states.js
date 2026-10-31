const { chromium } = require('playwright');
const chromePath = 'C:\\Users\\Abish\\AppData\\Local\\ms-playwright\\chromium-1228\\chrome-win64\\chrome.exe';

(async () => {
  const browser = await chromium.launch({ executablePath: chromePath, headless: true });
  const page = await browser.newPage();

  // Test 1: Empty state on Search page
  await page.goto('http://localhost:3000/home/search');
  await page.waitForTimeout(1000);
  const searchEmptyState = await page.evaluate(() => {
    const table = document.querySelector('table');
    const tbody = table ? table.querySelector('tbody') : null;
    const rows = tbody ? tbody.querySelectorAll('tr').length : 0;
    const emptyContainer = document.querySelector('.empty-state, .no-data, .alert-info, .dataTables_empty');
    return {
      hasTable: !!table,
      rowCount: rows,
      hasEmptyContainer: !!emptyContainer,
      emptyText: emptyContainer ? emptyContainer.textContent.trim() : 'NONE'
    };
  });
  console.log('Search page default/empty table state:', searchEmptyState);

  // Test 2: Empty appointment roster on Appointment List
  await page.goto('http://localhost:3000/home/appointmentlist');
  await page.waitForTimeout(1000);
  const apptEmptyState = await page.evaluate(() => {
    // Check if empty state exists when appointments are 0
    const emptyElement = document.querySelector('.no-appointments, .empty-state, .alert');
    return {
      hasEmptyElement: !!emptyElement,
      text: emptyElement ? emptyElement.textContent.trim() : 'NONE'
    };
  });
  console.log('Appointment List empty state:', apptEmptyState);

  // Test 3: Extreme text injection into table cell & header
  await page.goto('http://localhost:3000/patient/detail?patientid=2223997');
  await page.waitForTimeout(1000);
  const overflowTest = await page.evaluate(() => {
    const table = document.querySelector('table');
    if (!table) return null;
    const firstCell = table.querySelector('td');
    if (!firstCell) return null;
    const origWidth = firstCell.getBoundingClientRect().width;
    firstCell.textContent = 'EXTREMELY_LONG_UNBREAKABLE_STRING_OF_CHARACTERS_THAT_EXCEEDS_NORMAL_CELL_BOUNDARIES_WITHOUT_WHITESPACE_OR_HYPHENS_0123456789';
    const newWidth = firstCell.getBoundingClientRect().width;
    const tableWidth = table.getBoundingClientRect().width;
    const winWidth = window.innerWidth;
    return {
      origWidth: Math.round(origWidth),
      newWidth: Math.round(newWidth),
      tableWidth: Math.round(tableWidth),
      tableExceedsWindow: tableWidth > winWidth
    };
  });
  console.log('Table extreme unbroken text overflow test:', overflowTest);

  await browser.close();
})().catch(console.error);
