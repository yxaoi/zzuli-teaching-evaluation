'use strict';
const recordId = Number(new URLSearchParams(location.search).get('id'));
const fixture = top.__fixture;
const record = fixture.records.find(item => item.id === recordId);
fixture.formLoads.push({ id: recordId, at: top.Date.now() });
const limitedOpen = ['rate_open', 'rate_forever', 'rate_stop'].includes(fixture.scenario) && recordId === 1;
const fourthCourseLimited = fixture.scenario === 'rate_after_three' && fixture.completed.length === 3;
const priorLimits = fixture.rateEvents.filter(item => item.id === recordId && item.stage === 'open').length;
if ((limitedOpen || fourthCourseLimited) && (priorLimits === 0 || fixture.scenario === 'rate_forever')) {
  fixture.rateEvents.push({ id: recordId, stage: 'open', at: top.Date.now() });
  fixture.save();
  location.replace('/frame/errors/406.jsp');
} else {
fixture.save();
document.getElementById('caption').textContent = `课程/环节：${record.name} 学分：1.0 类别：${record.kind} 教师：${record.teacher}`;
for (let index = 0; index < 10; index++) {
  const row = document.createElement('tr');
  const label = document.createElement('td');
  label.textContent = `${index + 1}. 测试教学指标`;
  const cell = document.createElement('td');
  cell.id = `pjxx${index}`;
  const input = document.createElement('input');
  input.id = `sel_scorecj${index}`;
  input.type = 'text';
  input.setAttribute('aria-label', `第 ${index + 1} 项分数`);
  cell.append(input, document.createTextNode(' 请输入分数 最高分值为(10.00分)'));
  row.append(label, cell);
  document.querySelector('#zbtable tbody').append(row);
}
document.getElementById('closeForm').onclick = () => fixture.close();
document.getElementById('butSave').onclick = () => {
  const send = () => {
    const scores = [...document.querySelectorAll('input')].map(input => Number(input.value));
    const comment = document.getElementById('area0').value;
    const attempt = fixture.attempts.filter(item => item.id === recordId).length + 1;
    fixture.attempts.push({ id: recordId, scores, comment, attempt, at: top.Date.now() });
    fixture.save();
    if (fixture.scenario === 'hang') return;
    if (['rate_submit', 'rate_submit_page', 'rate_submit_dom', 'rate_submit_inline'].includes(fixture.scenario) && recordId === 1 && attempt === 1) {
      fixture.rateEvents.push({ id: recordId, stage: 'submit', at: top.Date.now() });
      fixture.save();
      if (fixture.scenario === 'rate_submit_page') location.replace('/frame/errors/406.jsp');
      else if (fixture.scenario === 'rate_submit_dom') fixture.dialog('您的账号访问太频繁，请1分钟后再试！');
      else if (fixture.scenario === 'rate_submit_inline') {
        const message = document.createElement('p');
        message.id = 'msg';
        message.textContent = '您的账号访问太频繁，请1分钟后再试！';
        document.body.append(message);
      }
      else top.alert('您的账号访问太频繁，请1分钟后再试！');
      return;
    }
    const invalid = scores.some(score => score < 8 || score > 10) || new Set(scores).size < 2 || !['无', '没有', '略'].includes(comment);
    const fail = invalid || fixture.scenario === 'retry_limit' || (['retry', 'dom'].includes(fixture.scenario) && recordId === 1 && attempt === 1);
    if (fixture.scenario === 'unknown') { top.alert('请求已受理'); return; }
    if (fixture.scenario === 'blocked') { top.alert('登录已过期，请重新登录'); return; }
    if (fail) {
      const message = '打分失败，请调整分数后重新提交。';
      if (fixture.scenario === 'dom') fixture.dialog(message); else top.alert(message);
      return;
    }
    const finish = () => {
      if (fixture.scenario === 'dom') fixture.dialog('评价成功，谢谢您的参与！', () => fixture.finish(recordId));
      else { top.alert('评价成功，谢谢您的参与！'); fixture.finish(recordId); }
    };
    if (fixture.scenario === 'stop') setTimeout(finish, 1800);
    else finish();
  };
  if (fixture.scenario === 'dom') fixture.dialog('是否确认提交评价？', send);
  else if (top.confirm('是否确认提交教学评价表？')) send();
};
}
