const KaasiStats = (() => {
  const formats = new Intl.NumberFormat('en-LK');
  const dateFormat = new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric'});
  const monthFormat = new Intl.DateTimeFormat('en-GB',{month:'long',year:'numeric'});
  const monthName = new Intl.DateTimeFormat('en-GB',{month:'long'});
  const displayDate = date => dateFormat.format(new Date(date+'T12:00:00'));
  let grain, receiptPaper, logo, assets, revision = 0, file;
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

  function createReceiptPaper() {
    const paper = document.createElement('canvas');
    paper.width = 360;
    paper.height = 640;
    const { width, height } = paper;
    const c = paper.getContext('2d');
    const heightMap = new Float32Array(width * height);
    const folds = [
      [68,68,-.66,95,4,14], [91,109,.52,111,13,-21], [290,138,-.86,87,8,13],
      [32,290,-.98,115,12,-21], [338,332,.52,136,9,18], [222,207,.72,118,15,14],
      [66,515,-.58,143,10,25], [128,557,.82,118,13,-28], [290,574,-.62,112,12,20],
      [330,460,1.01,107,6,-16], [142,631,.38,109,9,18],
      [27,124,1.12,51,4,-9], [103,42,.29,60,6,10], [281,68,.54,60,7,-11],
      [32,283,.25,71,7,10], [339,409,-.75,58,9,-11], [68,516,.71,68,5,-12],
      [259,511,.34,108,14,-16], [223,608,-.22,74,6,10],
    ].map(([x,y,angle,length,spread,depth]) => ({
      x,y,length,spread,depth,cos:Math.cos(angle),sin:Math.sin(angle)
    }));
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let surface = 4*Math.sin(x/28+y/50) + 5*Math.cos(x/44-y/39) + 2*Math.sin(x/20-y/27);
        for (const fold of folds) {
          const dx = x-fold.x, dy = y-fold.y;
          const along = dx*fold.cos + dy*fold.sin;
          if (Math.abs(along) >= fold.length) continue;
          const bend = 0.14*Math.abs(along+9) - 1.3*Math.sin(along/10);
          const across = dy*fold.cos - dx*fold.sin - bend;
          const taper = 1-(along/fold.length)**2;
          const spread = fold.spread*(.72+.28*taper)*(1+.2*Math.sin(along/15));
          surface += fold.depth*taper*taper*Math.exp(-Math.hypot(across,1.8)/spread);
        }
        heightMap[y*width+x] = surface;
      }
    }
    const pixels = c.createImageData(width,height);
    let seed = 193;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const dx = heightMap[y*width+Math.min(x+1,width-1)] - heightMap[y*width+Math.max(x-1,0)];
        const dy = heightMap[Math.min(y+1,height-1)*width+x] - heightMap[Math.max(y-1,0)*width+x];
        seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
        const grain = ((seed >>> 24)/255-.5)*9;
        const shade = Math.max(170,Math.min(252,232-dx*14-dy*12 + 6*Math.sin(x/52+y/71) + grain));
        const index = 4*(y*width+x);
        pixels.data[index] = shade;
        pixels.data[index+1] = shade;
        pixels.data[index+2] = shade+2;
        pixels.data[index+3] = 255;
      }
    }
    c.putImageData(pixels,0,0);
    return paper;
  }

  function receipt(data, total) {
    const c = document.getElementById('statsPoster').getContext('2d');
    c.drawImage(receiptPaper ||= createReceiptPaper(),0,0,1080,1920);
    const ink = '#252525';
    const mono = '"Lucida Console", "Courier New", monospace';
    const start = 88, end = 992;
    c.save();
    const print = (value,y,size,{x=start,align='left',weight=400,font=mono,maxWidth=904}={}) => {
      c.fillStyle = ink;
      c.textAlign = align;
      c.font = weight + ' ' + size + 'px ' + font;
      c.fillText(value,x,y,maxWidth);
    };
    const rule = y => {
      c.strokeStyle = '#454545';
      c.lineWidth = 2;
      c.setLineDash([8,6]);
      c.beginPath(); c.moveTo(start,y); c.lineTo(end,y); c.stroke();
      c.setLineDash([]);
    };
    const headline = {font:'Arial, sans-serif',weight:800};
    print('KAASI',350,108,headline);
    print(data.titleSuffix === 'year' ? 'YEAR IN REVIEW' : 'ALL-TIME STATS',431,52,headline);
    print(data.dates.toUpperCase(),502,36);
    rule(551);
    const right = {x:end,align:'right',maxWidth:350};
    print('ACTIVITY',609,36);
    print('COUNT',609,36,right);
    rule(634);
    const rows = [['EXPENSE ENTRIES',data.counts[0]],['INCOME ENTRIES',data.counts[1]],['DAYS TRACKED',data.days]];
    rows.forEach(([label,value],index) => {
      const y = 702 + index*76;
      print(label,y,43,{maxWidth:515});
      print(formats.format(value),y,43,right);
    });
    rule(902);
    print('TOTAL TRANSACTIONS',981,46,{weight:700,maxWidth:580});
    print(total,981,56,{...right,weight:700,maxWidth:300});
    rule(1019);
    if (data.day) {
      print('HIGHEST-SPEND DAY',1107,38,{maxWidth:530});
      print(displayDate(data.day[0]).toUpperCase(),1107,38,right);
    }
    c.fillStyle = ink;
    // The barcode is decorative and never encodes account or transaction data.
    const bars = [3,8,2,5,3,5,2,9,3,2,5,7,4,3,2,8,2,6,5,2,7,3,2,8,4,4,2,5,9,2,6,2,6,3,4,8,2,3,6,3,7,2,4,7,2,6,3,2,8,4,2,5];
    let x = (1080-bars.reduce((width,bar)=>width+bar+5,-5))/2;
    for (const bar of bars) {
      c.fillRect(x,1260,bar,107);
      x += bar+5;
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
