(() => {
  'use strict';

  const readable = value => typeof value === 'string' && value.trim() && !value.includes(':::');
  const letter = index => String.fromCharCode(65 + index);

  function element(tag, className, text) {
    const node = document.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function button(className, text) {
    const node = element('button', className, text);
    node.type = 'button';
    return node;
  }

  function cardPreview({ front, back }) {
    const section = element('section', 'sample-card');
    const flip = button('sample-flip');
    const face = element('span', 'sample-face', front);
    face.setAttribute('aria-live', 'polite');
    const hint = element('span', 'sample-hint', 'Cevabı göster');
    flip.append(face, hint);
    flip.addEventListener('click', () => {
      const reversed = flip.classList.toggle('is-back');
      face.textContent = reversed ? back : front;
      hint.textContent = reversed ? 'Ön yüze dön' : 'Cevabı göster';
    });
    section.append(element('h3', '', 'Örnek kart'), flip);
    return section;
  }

  // Yalnız nokta, çokgen ve doğru parçalarından oluşan şekilleri çiz.
  function withDiagram(question) {
    const parts = question?.stem?.split(':::diagram');
    if (parts?.length !== 2 || !parts[1].trim().endsWith(':::')) return question;
    const points = new Map();
    const lines = [];
    for (const raw of parts[1].trim().slice(0, -3).trim().split('\n')) {
      const [type, value] = raw.split(': ');
      if (!value) return question;
      const [a, b, c] = value.split('|').map(v => v.trim());
      if (type === 'point' && /^[A-Z]$/.test(a) && isFinite(+b) && isFinite(+c)) points.set(a, [+b, -c]);
      else if (type === 'polygon') lines.push([...a.split(','), a.split(',')[0]]);
      else if (type === 'segment') lines.push([a, b]);
      else if (!['id', 'title', 'axes'].includes(type)) return question;
    }
    if (!points.size || !lines.length || lines.flat().some(k => !points.has(k))) return question;
    const xs = [...points.values()].map(p => p[0]);
    const ys = [...points.values()].map(p => p[1]);
    const left = Math.min(...xs), top = Math.min(...ys);
    const w = Math.max(...xs) - left, h = Math.max(...ys) - top;
    if (!w || !h) return question;
    const scale = Math.min(260 / w, 180 / h);
    const coord = ([x, y]) => [(x - left) * scale + 20, (y - top) * scale + 20];
    function svgNode(tag, attrs) {
      const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
      for (const [key, val] of Object.entries(attrs)) node.setAttribute(key, val);
      return node;
    }
    const diagram = svgNode('svg', {viewBox: '0 0 ' + (w * scale + 40) + ' ' + (h * scale + 40),
      role: 'img', 'aria-label': 'Soru şekli · ' + [...points.keys()].join(', '), width: '100%', height: 210});
    for (const line of lines) diagram.append(svgNode('polyline', {points: line.map(k => coord(points.get(k)).join(',')).join(' '),
      fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6}));
    for (const [key, point] of points) {
      const [x, y] = coord(point);
      const label = svgNode('text', {x: x + (x <= 20 ? -14 : 5), y: y >= h * scale + 20 ? y + 16 : y - 5, fill: 'currentColor', 'font-size': 14});
      label.textContent = key;
      diagram.append(label);
    }
    return {...question, stem: parts[0].trim(), diagram};
  }

  function questionPreview({ stem, choices, answer, solution, diagram }) {
    const section = element('section', 'sample-question');
    const group = element('div', 'sample-choices');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Cevabını seç');
    const result = element('p', 'sample-result');
    result.setAttribute('role', 'status');
    const explanation = element('details', 'sample-solution');
    explanation.append(element('summary', '', 'Çözüm'), element('p', '', solution));
    const retry = button('sample-retry', 'Tekrar dene');
    explanation.hidden = retry.hidden = true;

    const rows = choices.map((choice, index) => {
      const row = button('sample-choice');
      row.append(element('b', '', letter(index)), element('span', '', choice));
      row.addEventListener('click', () => {
        if (!retry.hidden) return;
        const correct = index === answer;
        rows.forEach((option, i) => {
          option.setAttribute('aria-disabled', 'true');
          if (index !== i) option.tabIndex = -1;
        });
        rows[answer].classList.add('is-correct');
        if (!correct) row.classList.add('is-wrong');
        result.textContent = correct ? 'Doğru!' : 'Yanlış. Doğru cevap ' + letter(answer) + '.';
        explanation.hidden = !readable(solution);
        retry.hidden = false;
      });
      group.append(row);
      return row;
    });

    retry.addEventListener('click', () => {
      rows.forEach(row => {
        row.classList.remove('is-correct', 'is-wrong');
        row.removeAttribute('aria-disabled');
        row.removeAttribute('tabindex');
      });
      result.textContent = '';
      explanation.open = false;
      explanation.hidden = retry.hidden = true;
      rows[0].focus();
    });
    section.append(element('h3', '', 'Örnek soru'), element('p', 'sample-stem', stem),
      ...(diagram ? [diagram] : []), group, result, explanation, retry);
    return section;
  }

  window.balpyOrnekleri = (container, item) => {
    const card = item.sample?.card;
    const question = item.webQuestion ?? withDiagram(item.sample?.question);
    container.replaceChildren();
    container.classList.add('lesson-samples');
    if (readable(card?.front) && readable(card.back)) container.append(cardPreview(card));
    if (readable(question?.stem) && Array.isArray(question.choices) &&
        question.choices.length >= 2 && question.choices.every(readable) &&
        Number.isInteger(question.answer) && question.answer >= 0 &&
        question.answer < question.choices.length) {
      container.append(questionPreview(question));
    }
    container.hidden = !container.childElementCount;
  };
})();
