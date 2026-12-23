'use strict';
window.renderRows = () => {
  const fixture = top.__fixture;
  const body = document.querySelector('#keywords tbody');
  body.replaceChildren();
  fixture.records.filter(record => !fixture.completed.includes(record.id)).forEach((record, index) => {
    const row = document.createElement('tr');
    row.id = `tr${index}`;
    const data = [['', fixture.updated ? index + 1 : record.sequence], ['kc', record.name], ['js', record.teacher], ['pjlb', record.kind], ['wjdc', '']];
    for (const [suffix, text] of data) {
      const cell = document.createElement('td');
      if (suffix) cell.id = `${row.id}_${suffix}`;
      cell.textContent = text;
      row.append(cell);
    }
    const link = document.createElement('a');
    link.href = '#';
    link.textContent = '评价';
    link.onclick = event => { event.preventDefault(); fixture.open(record.id); };
    row.lastElementChild.append(link);
    body.append(row);
  });
};
renderRows();
