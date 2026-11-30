const KaasiStats = (() => {
  const formats = new Intl.NumberFormat('en-LK');
  const dateFormat = new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric'});
  const monthFormat = new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric'});
  const monthName = new Intl.DateTimeFormat('en-GB',{month:'long'});
  const displayDate = date => dateFormat.format(new Date(date+'T12:00:00'));
  let grain, logo, assets, revision = 0, file;
  function summarize(data, period, today) {
    const counts = [0,0,0], totals = [0,0], top = [[],[]];
    const days = new Set(), months = new Set(), years = new Set();
    const byDay = new Map(), byMonth = new Map();
    const excluded = new Set(data.settings?.hiddenCategoryRules?.excludeFromStats === true ? data.hiddenCategories : []);
    let first, last;
    function collect(row, kind) {
      const date = row?.date, amount = Number(row?.amount);
      if (kind < 0 || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today || !Number.isFinite(amount) || amount <= 0) return;
      const category = row.category || (kind === 2 ? '' : kind === 1 ? 'Income' : 'Other');
      if (excluded.has(category)) return;
      const year = date.slice(0,4), month = date.slice(0,7);
      years.add(year);
      if (period !== 'all' && period !== year) return;
      counts[kind]++;
      days.add(date);
      months.add(month);
      if (!first || date < first) first = date;
      if (!last || date > last) last = date;
      if (kind === 2) return;
      const cents = Math.round(amount * 100);
      totals[kind] += cents;
      const entries = top[kind];
      entries.push(row);
      entries.sort((a,b) => Number(b.amount) - Number(a.amount));
      if (entries.length > 5) entries.pop();
      if (kind === 0) {
        byDay.set(date,(byDay.get(date)||0)+cents);
        byMonth.set(month,(byMonth.get(month)||0)+cents);
      }
    }
    for (const row of data.transactions || []) collect(row,['expense','income'].indexOf(row?.type));
    for (const row of data.creditCard?.transactions || []) collect(row,2);
    function peak(map) {
      let best;
      for (const item of map) if (!best || item[1]>best[1] || (item[1]===best[1] && item[0]<best[0])) best=item;
      return best;
    }
    return {counts,totals,top,first,last,years,days:days.size,months:months.size,day:peak(byDay),month:peak(byMonth)};
  }
  function createGrain() {
    const grain = document.createElement('canvas');
    grain.width = grain.height = 180;
    const grainContext = grain.getContext('2d');
    const pixels = grainContext.createImageData(grain.width, grain.height);
    let seed = 731;
    for (let i = 0; i < pixels.data.length; i += 4) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const shade = 32 + (seed >>> 24) * 0.75;
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = shade;
      pixels.data[i + 3] = 255;
    }
    grainContext.putImageData(pixels, 0, 0);
    return grain;
  }
  function group(title, rows, note) {
    const section = document.createElement('section');
    const heading = document.createElement('h3');
    heading.textContent = title;
    const list = document.createElement('dl');
    for (const [label, value, detail] of rows) {
      const row = document.createElement('div');
      const name = document.createElement('dt');
      const stat = document.createElement('dd');
      name.textContent = label;
      stat.textContent = value;
      if (detail) {
        const description = document.createElement('div');
        description.className = 'stats-detail';
        description.textContent = detail;
        name.append(description);
      }
      row.append(name, stat);
      list.append(row);
    }
    section.append(heading,list);
    if (note) {
      const footnote = document.createElement('p');
      footnote.textContent = note;
      section.append(footnote);
    }
    return section;
  }
  function poster(data, total) {
    const canvas = document.getElementById('statsPoster');
    const c = canvas.getContext('2d');
    const charcoal = '#121212';
    const orange = '#e67e26';
    c.fillStyle = charcoal;
    c.fillRect(0,0,1080,1920);
    for (const [x,y,r,color] of [[1000,360,540,'rgba(59,130,246,.12)'],[260,1450,760,'rgba(230,126,38,.29)']]) {
      const glow=c.createRadialGradient(x,y,0,x,y,r);
      glow.addColorStop(0,color); glow.addColorStop(1,'transparent');
      c.fillStyle=glow; c.fillRect(0,0,1080,1920);
    }
    c.save();
    c.globalAlpha = 38 / 255;
    c.globalCompositeOperation = 'soft-light';
    c.imageSmoothingEnabled = false;
    c.scale(2.6,2.6);
    c.fillStyle = c.createPattern(grain, 'repeat');
    c.fillRect(0,0,1080/2.6,1920/2.6);
    c.restore();
    const text = (value,y,font,color='#fff',x=540,maxWidth=900) => {
      c.fillStyle=color;
      c.font=font;
      c.textAlign='center';
      c.fillText(value,x,y,maxWidth);
    };
    const headingFont = '132px "Instrument Serif", Georgia, serif';
    const headingBaseline = 375;
    const wordmarkHeight = 134;
    const wordmarkWidth = wordmarkHeight * 3514.01 / 1199.88;
    const gap = 24;
    c.font = headingFont;
    const prefixWidth = c.measureText('My').width;
    const suffixWidth = c.measureText(data.titleSuffix).width;
    const titleLeft = (1080 - prefixWidth - suffixWidth - wordmarkWidth - gap * 2) / 2;
    const logoLeft = titleLeft + prefixWidth + gap;
    text('My',headingBaseline,headingFont,'#fff',titleLeft + prefixWidth / 2);
    c.drawImage(logo,logoLeft,headingBaseline - 93,wordmarkWidth,wordmarkHeight);
    text(data.titleSuffix,headingBaseline,headingFont,'#fff',logoLeft + wordmarkWidth + gap + suffixWidth / 2);
    text(data.dates,465,'500 34px Satoshi, system-ui, sans-serif','#a1a1aa');
    let size=400;
    const numeralFont = () => size+'px "Instrument Serif", Georgia, serif';
    c.font=numeralFont();
    const width=c.measureText(total).width;
    if (width>900) size=Math.floor(size*900/width);
    text(total,990,numeralFont(),orange);
    text('transactions logged',1084,'500 58px Satoshi, system-ui, sans-serif');
    c.strokeStyle='rgba(255,255,255,.18)'; c.lineWidth=2;
    c.beginPath(); c.moveTo(92,1200); c.lineTo(988,1200); c.stroke();
    const supporting = [[data.counts[0],'expenses logged'],[data.counts[1],'income entries'],[data.days,'days with activity']];
    supporting.forEach(([value,label],index) => {
      const x=[240,540,840][index];
      text(formats.format(value),1340,'85px "Instrument Serif", Georgia, serif','#fff',x,255);
      text(label,1407,'500 33px Satoshi, system-ui, sans-serif','#a1a1aa',x,255);
    });
    const spendDay = data.day ? displayDate(data.day[0]) : '';
    if (spendDay) {
      text('Highest-spend day · ' + spendDay,1510,'500 38px Satoshi, system-ui, sans-serif','#a1a1aa');
    }
  }

  function receipt(data, total) {
    const c = document.getElementById('statsPoster').getContext('2d');
    const ink = '#26211b';
    const stock = c.createRadialGradient(380,390,100,480,920,1280);
    stock.addColorStop(0,'#d9d0be');
    stock.addColorStop(1,'#aaa18f');
    c.fillStyle = stock;
    c.fillRect(0,0,1080,1920);

    c.save();
    c.translate(540,860);
    c.rotate(-0.018);
    c.translate(-540,-860);
    const left = 120, right = 960, top = 196, bottom = 1538;
    const paper = new Path2D();
    // Uneven teeth mimic a receipt torn from a printer.
    paper.moveTo(left,top);
    for (let x = left + 10; x < right; x += 10) paper.lineTo(x,top + (x % 20 ? -2 : 3));
    paper.lineTo(right,top);
    paper.lineTo(right,bottom);
    for (let x = right - 10; x > left; x -= 10) paper.lineTo(x,bottom + (x % 20 ? 5 : -3));
    paper.lineTo(left,bottom);
    paper.closePath();
    c.shadowColor = 'rgba(53,42,26,.32)';
    c.shadowBlur = 42;
    c.shadowOffsetY = 20;
    c.fillStyle = '#f5eedc';
    c.fill(paper);
    c.shadowColor = 'transparent';
    c.clip(paper);

    // Soft creases and fine feed lines sit beneath the ink.
    for (const [x,y,angle] of [[535,589,-.035],[540,1151,.079],[530,1471,-.041]]) {
      c.save();
      c.translate(x,y);
      c.rotate(angle);
      const fold = c.createLinearGradient(0,-38,0,36);
      fold.addColorStop(0,'transparent');
      fold.addColorStop(.45,'rgba(120,101,75,.17)');
      fold.addColorStop(.51,'rgba(255,255,255,.64)');
      fold.addColorStop(1,'transparent');
      c.fillStyle = fold;
      c.fillRect(-520,-38,1040,74);
      c.restore();
    }
    c.fillStyle = 'rgba(72,58,40,.055)';
    for (let y = top + 3; y < bottom; y += 8) c.fillRect(left,y,right-left,1);
    c.save();
    c.globalAlpha = .28;
    c.globalCompositeOperation = 'soft-light';
    c.fillStyle = c.createPattern(grain ||= createGrain(),'repeat');
    c.fillRect(left,top-4,right-left,bottom-top+10);
    c.restore();

    const mono = '"Courier New", monospace';
    const print = (value,y,size,{x=540,align='center',weight=700,maxWidth=690}={}) => {
      c.fillStyle = ink;
      c.textAlign = align;
      c.font = weight + ' ' + size + 'px ' + mono;
      c.fillText(value,x,y,maxWidth);
    };
    const start = 194, end = 886;
    const rule = y => {
      c.strokeStyle = 'rgba(38,33,27,.65)';
      c.lineWidth = 3;
      c.setLineDash([12,8]);
      c.beginPath(); c.moveTo(start,y); c.lineTo(end,y); c.stroke();
      c.setLineDash([]);
    };
    print('KAASI',369,112);
    print(data.titleSuffix === 'year' ? 'YEAR IN REVIEW' : 'ALL-TIME STATS',433,44);
    print(data.dates.toUpperCase(),487,33);
    rule(542);
    const rows = [['EXPENSE ENTRIES',data.counts[0]],['INCOME ENTRIES',data.counts[1]],['DAYS TRACKED',data.days]];
    rows.forEach(([label,value],index) => {
      const y = 634 + index * 87;
      print(label,y,39,{x:start,align:'left',maxWidth:400});
      print(formats.format(value),y,47,{x:end,align:'right',maxWidth:240});
    });
    rule(874);
    print('TOTAL TRANSACTIONS',962,45);
    print(total,1123,180);
    rule(1185);
    if (data.day) {
      print('HIGHEST-SPEND DAY',1260,35);
      print(displayDate(data.day[0]).toUpperCase(),1312,41);
    }
    c.fillStyle = ink;
    // Decorative printer marks, independent of the user's data.
    const bars = [4,2,2,5,2,3,1,4,3,1,2,5,4,2,3,1,5,2,2,4,1,3,5,2,2,4,3,1,2,4,1,5,2,3,2,1,4,4,2,3,1,2,5,2,4];
    let x = 540 - bars.reduce((width,bar) => width + bar + 3,-3) / 2;
    for (const bar of bars) {
      c.fillRect(x,data.day ? 1390 : 1295,bar,47);
      x += bar + 3;
    }
    c.restore();
  }

  function loadAssets() {
    if (!assets) {
      logo = new Image();
      logo.src = 'img/FullLogo.svg';
      grain ||= createGrain();
      assets = Promise.all([logo.decode(),document.fonts.load('132px "Instrument Serif"'),document.fonts.load('500 58px Satoshi')]);
    }
    return assets;
  }
  async function open() {
    const token = ++revision, today = getCurrentDateString(), year = today.slice(0,4);
    const picker = document.getElementById('statsPeriod'), list = document.getElementById('statsList');
    const save = document.getElementById('statsExport'), share = document.getElementById('statsShare');
    const period = picker.value || year;
    const data = summarize(state,period,today);
    data.years.add(year);
    picker.replaceChildren(...[...data.years].sort().reverse().map(y=>new Option(y,y)),new Option('All time','all'));
    picker.value = period;
    if (!picker.value) { picker.value=year; return open(); }
    picker.onchange = open;
    const total = formats.format(data.counts.reduce((a,b)=>a+b,0));
    const rankedEntries = (rows,fallback) => rows.map(row => [
      row.description?.trim() || fallback, formatCurrency(Number(row.amount)), displayDate(row.date)
    ]);
    const peakRow = (label,peak,monthly) => peak ? [label,formatCurrency(peak[1]/100),monthly ? monthFormat.format(new Date(peak[0]+'-01T12:00:00')) : displayDate(peak[0])] : [label,'—'];
    const note = data.first ? '' : 'No transactions recorded for this period.';
    list.replaceChildren(group('Transactions', [
      ['Total transactions',total],
      ...['Expense entries','Income entries','Credit card purchases'].map((label,i)=>[label,formats.format(data.counts[i])]),
      ['Recorded income',formatCurrency(data.totals[1]/100)],
      ['Recorded expenses',formatCurrency(data.totals[0]/100)]
    ],note),
      group('Highlights',[peakRow('Highest-spend month',data.month,true),peakRow('Highest-spend day',data.day,false)]),
      group('Top five expenses',rankedEntries(data.top[0],'Expense'),data.top[0].length ? '' : 'No expenses in this period.'),
      group('Top five income entries',rankedEntries(data.top[1],'Income'),data.top[1].length ? '' : 'No income in this period.'),
      group('Activity',[['First transaction',data.first ? displayDate(data.first) : '—'],['Latest transaction',data.last ? displayDate(data.last) : '—'],['Days tracked',formats.format(data.days)],['Active months',formats.format(data.months)]]));
    const canvas = document.getElementById('statsPoster');
    const style = document.getElementById('statsShareStyle');
    style.onchange = null;
    canvas.parentElement.hidden = !data.first;
    save.disabled = true;
    share.hidden = true;
    file = null;
    if (!data.first) return;
    data.titleSuffix = period === 'all' ? 'stats' : 'year';
    data.title = 'My Kaasi ' + data.titleSuffix;
    const month = today.slice(5,7);
    data.dates = period;
    if (period === 'all') {
      data.dates = 'Since ' + monthFormat.format(new Date(data.first+'T12:00:00'));
    } else if (period === year && month !== '12') {
      data.dates = month === '01' ? 'January ' + year :
        'January to ' + monthName.format(new Date(today+'T12:00:00')) + ' ' + year;
    }
    async function renderShareImage(renderToken = ++revision) {
      const printStyle = style.value === 'receipt';
      save.disabled = true;
      share.hidden = true;
      file = null;
      try {
        if (!printStyle) await loadAssets();
        if (renderToken !== revision) return;
        if (printStyle) receipt(data,total);
        else poster(data,total);
        const spendDay = data.day ? '. Highest-spend day: ' + displayDate(data.day[0]) : '';
        canvas.setAttribute('aria-label', data.title + ', ' + data.dates + ': ' + total +
          ' transactions logged, ' + formats.format(data.counts[0]) + ' expenses logged, ' +
          formats.format(data.counts[1]) + ' income entries, ' + formats.format(data.days) + ' days with activity' + spendDay);
        const blob = await new Promise(resolve => canvas.toBlob(resolve,'image/png'));
        if (renderToken !== revision) return;
        if (!blob) throw new Error('Image unavailable');
        const filename = 'my-kaasi-' + period + (printStyle ? '-receipt' : '') + '.png';
        file = new File([blob],filename,{type:'image/png'});
        save.disabled = false;
        share.hidden = !navigator.canShare?.({files:[file]});
      } catch {
        if (renderToken === revision) {
          if (!printStyle) assets = null;
          showNotification('Could not prepare the share image. Reopen Stats to retry.','error');
        }
      }
    }
    save.onclick = () => {
      if (!file) return;
      const url=URL.createObjectURL(file), link=document.createElement('a');
      link.href=url; link.download=file.name; link.click();
      setTimeout(()=>URL.revokeObjectURL(url),60000);
    };
    share.onclick = async () => {
      if (!file) return;
      try { await navigator.share({files:[file]}); }
      catch (error) { if (error.name!=='AbortError') showNotification('Sharing is unavailable. Use Save image.','warning'); }
    };
    style.onchange = () => renderShareImage();
    await renderShareImage(token);
  }
  return {open,summarize};
})();
