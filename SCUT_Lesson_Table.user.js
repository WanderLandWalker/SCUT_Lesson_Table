// ==UserScript==
// @name         SCUT_Lesson_Table
// @namespace    http://xsjw2018.jw.scut.edu.cn/SCUT_Lesson_table
// @version      2.0
// @description  华工教务导出课表 - 支持 JSON/CSV/iCal/Markdown 多格式导出，可选字段
// @author       mengyiqwq
// @match        http://xsjw2018.jw.scut.edu.cn/*
// @icon         https://www.google.com/s2/favicons?sz=64&domain=scut.edu.cn
// @grant        GM_addStyle
// @license      GPL-3.0 License
// @downloadURL  https://update.greasyfork.org.cn/scripts/450579/SCUT_Lesson_Table.user.js
// @updateURL    https://update.greasyfork.org.cn/scripts/450579/SCUT_Lesson_Table.meta.js
// ==/UserScript==

(function() {
    'use strict';

    var PERIOD_TIMES = {
        '1':  { start: '08:50', end: '09:35' },
        '2':  { start: '09:40', end: '10:25' },
        '3':  { start: '10:40', end: '11:25' },
        '4':  { start: '11:30', end: '12:15' },
        '5':  { start: '14:00', end: '14:45' },
        '6':  { start: '14:50', end: '15:35' },
        '7':  { start: '15:55', end: '16:40' },
        '8':  { start: '16:45', end: '17:30' },
        '9':  { start: '19:00', end: '19:45' },
        '10': { start: '19:50', end: '20:35' },
        '11': { start: '20:40', end: '21:25' }
    };

    var FIELDS = [
        { key: 'kcmc',    label: '课程名称',    group: 'basic',    defaultOn: true  },
        { key: 'kch',     label: '课程号',      group: 'basic',    defaultOn: true  },
        { key: 'xm',      label: '教师',        group: 'basic',    defaultOn: true  },
        { key: 'zcmc',    label: '教师职称',    group: 'basic',    defaultOn: false },
        { key: 'zfjmc',   label: '主辅讲',      group: 'basic',    defaultOn: false },
        { key: 'xqj_mc',  label: '星期',        group: 'basic',    defaultOn: true  },
        { key: 'jcs',     label: '节次',        group: 'basic',    defaultOn: true  },
        { key: 'zcd',     label: '时间/周次',   group: 'basic',    defaultOn: true  },
        { key: 'cdmc',    label: '上课地点',    group: 'basic',    defaultOn: true  },
        { key: 'xf',      label: '学分',        group: 'basic',    defaultOn: true  },
        { key: 'jxbmc',   label: '教学班',      group: 'extended', defaultOn: false },
        { key: 'jxbzc',   label: '教学班组成',  group: 'extended', defaultOn: false },
        { key: 'xkbz',    label: '选课备注',    group: 'extended', defaultOn: false },
        { key: 'kcxszc',  label: '课程学时组成',group: 'extended', defaultOn: false },
        { key: 'zhxs',    label: '周学时',      group: 'extended', defaultOn: false },
        { key: 'zxs',     label: '总学时',      group: 'extended', defaultOn: false },
        { key: 'kczxs',   label: '课程总学时',  group: 'extended', defaultOn: false },
        { key: 'khfsmc',  label: '考核方式',    group: 'extended', defaultOn: false },
        { key: 'ksfsmc',  label: '考试方式',    group: 'extended', defaultOn: false },
        { key: 'skfsmc',  label: '授课方式名称',group: 'extended', defaultOn: false },
        { key: 'cxbjmc',  label: '重修标记',    group: 'extended', defaultOn: false },
        { key: 'kcxz',    label: '课程性质',    group: 'extended', defaultOn: false },
        { key: 'kcbj',    label: '课程标记',    group: 'extended', defaultOn: false }
    ];

    var courseData = [];
    var studentInfo = null;
    var dataReady = false;
    var panelCreated = false;

    var $btn, $overlay, $panel, $status, $tbody;

    function getFirstMonday(year) {
        var d = new Date(year, 0, 1);
        var day = d.getDay();
        var offset = (day === 0 ? 1 : (day <= 1 ? 1 - day : 8 - day));
        d.setDate(d.getDate() + offset);
        return d;
    }

    function getWeekDate(year, weekNum) {
        var mon = getFirstMonday(year);
        mon.setDate(mon.getDate() + (weekNum - 1) * 7);
        return mon;
    }

    function pad2(n) { return n < 10 ? '0' + n : '' + n; }

    function toIcalDate(year, weekNum, dayOfWeek, timeStr) {
        var d = getWeekDate(year, weekNum);
        d.setDate(d.getDate() + (dayOfWeek - 1));
        var parts = timeStr.split(':');
        return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + 'T' + parts[0] + parts[1] + '00';
    }

    function parseWeeks(str) {
        if (!str) return [];
        var weeks = [];
        var s = str.replace(/周/g, '');
        var parts = s.split(/[,，]/);
        for (var i = 0; i < parts.length; i++) {
            var p = parts[i].trim();
            if (!p) continue;
            if (p.indexOf('-') >= 0) {
                var range = p.split('-');
                var a = parseInt(range[0], 10);
                var b = parseInt(range[1], 10);
                if (!isNaN(a) && !isNaN(b)) for (var j = a; j <= b; j++) weeks.push(j);
            } else {
                var n = parseInt(p, 10);
                if (!isNaN(n)) weeks.push(n);
            }
        }
        return weeks;
    }

    function parseSessions(str) {
        if (!str) return [];
        var sessions = [];
        if (str.indexOf('-') >= 0) {
            var range = str.split('-');
            var a = parseInt(range[0], 10);
            var b = parseInt(range[1], 10);
            if (!isNaN(a) && !isNaN(b)) for (var j = a; j <= b; j++) sessions.push(j);
        } else {
            var n = parseInt(str, 10);
            if (!isNaN(n)) sessions.push(n);
        }
        return sessions;
    }

    function getDayNum(xqj) {
        var map = { '1':1,'2':2,'3':3,'4':4,'5':5,'6':6,'7':7,
                    '星期一':1,'星期二':2,'星期三':3,'星期四':4,
                    '星期五':5,'星期六':6,'星期日':7 };
        return map[xqj] || parseInt(xqj, 10) || 0;
    }

    function escapeIcalText(s) {
        if (!s) return '';
        return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
    }

    function escapeHtml(s) {
        if (!s) return '';
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;').replace(/\n/g, ' ');
    }

    function escapeCsv(s) {
        if (!s) return '';
        s = String(s).replace(/\r?\n/g, ' ');
        if (s.indexOf(',') >= 0 || s.indexOf('"') >= 0) return '"' + s.replace(/"/g, '""') + '"';
        return s;
    }

    function getVal(item, key) {
        if (key === 'xqj_mc') {
            var dayNames = { '1':'星期一','2':'星期二','3':'星期三','4':'星期四',
                             '5':'星期五','6':'星期六','7':'星期日' };
            return dayNames[item.xqj] || item.xqj || '';
        }
        return item[key] || '';
    }

    function download(content, fileName, mimeType) {
        var blob = new Blob([content], { type: mimeType || 'text/plain;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var link = document.createElement('a');
        link.download = fileName;
        link.href = url;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }

    function getSelectedFields() {
        if (!$panel) return [];
        var selected = [];
        var boxes = $panel.querySelectorAll('.__chk_grid input[type=checkbox]');
        for (var i = 0; i < boxes.length; i++) {
            if (boxes[i].checked) {
                var key = boxes[i].getAttribute('data-field');
                for (var j = 0; j < FIELDS.length; j++) {
                    if (FIELDS[j].key === key) { selected.push(FIELDS[j]); break; }
                }
            }
        }
        return selected;
    }

    function getSelectedFormats() {
        if (!$panel) return [];
        var fmts = [];
        var boxes = $panel.querySelectorAll('.__fmt_grid input[type=checkbox]');
        for (var i = 0; i < boxes.length; i++) {
            if (boxes[i].checked) fmts.push(boxes[i].getAttribute('data-fmt'));
        }
        return fmts;
    }

    function getBaseName() {
        var semName = '';
        if (studentInfo) {
            semName = (studentInfo.XNMC || '').replace(/\s/g, '') + '_' + (studentInfo.XQMMC || '') + '学期';
        }
        return '课表_' + (semName || 'export');
    }

    function buildIcal() {
        var lines = [
            'BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//SCUT Lesson Table//CN',
            'CALSCALE:GREGORIAN','METHOD:PUBLISH','X-WR-CALNAME:SCUT 课表',
            'X-WR-TIMEZONE:Asia/Shanghai',
            'BEGIN:VTIMEZONE','TZID:Asia/Shanghai',
            'BEGIN:STANDARD','DTSTART:19700101T000000','TZOFFSETFROM:+0800','TZOFFSETTO:+0800',
            'END:STANDARD','END:VTIMEZONE'
        ];
        var year = 2025;
        if (studentInfo && studentInfo.XNMC) {
            var m = studentInfo.XNMC.match(/(\d{4})/);
            if (m) year = parseInt(m[1], 10);
        }
        for (var i = 0; i < courseData.length; i++) {
            var item = courseData[i];
            var dayNum = getDayNum(item.xqj);
            if (!dayNum) continue;
            var sessions = parseSessions(item.jcs);
            if (!sessions.length) continue;
            var startS = sessions[0];
            var endS = sessions[sessions.length - 1];
            var tStart = PERIOD_TIMES[String(startS)];
            var tEnd   = PERIOD_TIMES[String(endS)];
            if (!tStart || !tEnd) continue;
            var weeks = parseWeeks(item.zcd);
            if (!weeks.length) continue;
            var name = item.kcmc || '课程';
            var teacher = item.xm || '';
            var zfj = item.zfjmc || '';
            var location = item.cdmc || '';
            var kch = item.kch || '';
            var xf = item.xf || '';
            var kcxz = item.kcxz || '';
            var title = name;
            if (teacher) title += '(' + teacher + ')';
            if (zfj) title += '[辅:' + zfj + ']';
            var desc = '课程号: ' + kch;
            if (teacher) desc += '\\n教师: ' + teacher;
            if (zfj) desc += '\\n主辅讲: ' + zfj;
            if (xf) desc += '\\n学分: ' + xf;
            if (kcxz) desc += '\\n课程性质: ' + kcxz;
            for (var w = 0; w < weeks.length; w++) {
                var wn = weeks[w];
                var dtS = toIcalDate(year, wn, dayNum, tStart.start);
                var dtE = toIcalDate(year, wn, dayNum, tEnd.end);
                var uid = 'scut-' + (kch || i) + '-w' + wn + '-d' + dayNum + '-j' + startS + '@scut.edu.cn';
                lines.push('BEGIN:VEVENT');
                lines.push('DTSTART;TZID=Asia/Shanghai:' + dtS);
                lines.push('DTEND;TZID=Asia/Shanghai:' + dtE);
                lines.push('SUMMARY:' + escapeIcalText(title));
                lines.push('LOCATION:' + escapeIcalText(location));
                lines.push('DESCRIPTION:' + desc);
                lines.push('UID:' + uid);
                lines.push('BEGIN:VALARM','TRIGGER:-PT30M','ACTION:DISPLAY','DESCRIPTION:Reminder','END:VALARM');
                lines.push('END:VEVENT');
            }
        }
        lines.push('END:VCALENDAR');
        return lines.join('\r\n');
    }

    function buildMarkdown(fields) {
        var byDay = {};
        for (var d = 1; d <= 7; d++) byDay[d] = [];
        for (var i = 0; i < courseData.length; i++) {
            var dn = getDayNum(courseData[i].xqj);
            if (dn >= 1 && dn <= 7) byDay[dn].push(courseData[i]);
        }
        for (var d2 = 1; d2 <= 7; d2++) {
            byDay[d2].sort(function(a, b) { return (parseSessions(a.jcs)[0] || 0) - (parseSessions(b.jcs)[0] || 0); });
        }
        var lines = [];
        var semTitle = '';
        if (studentInfo) semTitle = (studentInfo.XNMC || '') + ' 第' + (studentInfo.XQMMC || '') + '学期';
        lines.push('# ' + (semTitle || '课表'));
        lines.push('');
        var headers = [], seps = [];
        for (var f = 0; f < fields.length; f++) { headers.push(fields[f].label); seps.push('---'); }
        lines.push('| ' + headers.join(' | ') + ' |');
        lines.push('| ' + seps.join(' | ') + ' |');
        for (var day = 1; day <= 7; day++) {
            var list = byDay[day];
            for (var ci = 0; ci < list.length; ci++) {
                var cells = [];
                for (var fi = 0; fi < fields.length; fi++) {
                    cells.push(String(getVal(list[ci], fields[fi].key)).replace(/\|/g, '\\|').replace(/\n/g, ' '));
                }
                lines.push('| ' + cells.join(' | ') + ' |');
            }
        }
        return lines.join('\n');
    }

    function injectStyles() {
        var css = '';
        css += '#__scut_export_btn{position:fixed;bottom:20px;right:20px;z-index:99999;';
        css += 'padding:10px 20px;background:#0078d4;color:#fff;border:none;border-radius:6px;';
        css += 'font-size:14px;cursor:pointer;box-shadow:0 2px 8px rgba(0,0,0,.3);}';
        css += '#__scut_export_btn:hover{background:#005fa3;}';
        css += '#__scut_export_btn .__scut_dot{display:none;width:8px;height:8px;';
        css += 'background:#4caf50;border-radius:50%;margin-left:6px;vertical-align:middle;}';
        css += '#__scut_export_overlay{display:none;position:fixed;top:0;left:0;width:100%;height:100%;';
        css += 'background:rgba(0,0,0,.45);z-index:100000;}';
        css += '#__scut_export_panel{display:none;position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);';
        css += 'width:680px;max-height:85vh;background:#fff;border-radius:10px;box-shadow:0 4px 20px rgba(0,0,0,.3);';
        css += 'z-index:100001;font-family:-apple-system,BlinkMacSystemFont,Segoe UI,Roboto,sans-serif;flex-direction:column;}';
        css += '.__p_head{display:flex;align-items:center;justify-content:space-between;';
        css += 'padding:16px 20px;border-bottom:1px solid #e0e0e0;background:#f8f9fa;border-radius:10px 10px 0 0;}';
        css += '.__p_head h3{margin:0;font-size:17px;color:#333;}';
        css += '.__p_close{background:none;border:none;font-size:22px;cursor:pointer;color:#999;padding:0 4px;line-height:1;}';
        css += '.__p_close:hover{color:#333;}';
        css += '.__p_body{padding:16px 20px;overflow-y:auto;flex:1;}';
        css += '.__sec{margin-bottom:18px;}';
        css += '.__sec_title{font-size:13px;font-weight:600;color:#555;margin-bottom:8px;';
        css += 'display:flex;align-items:center;justify-content:space-between;}';
        css += '.__preset_btn{background:#e8f0fe;color:#1a73e8;border:none;border-radius:4px;';
        css += 'padding:2px 10px;font-size:12px;cursor:pointer;margin-left:6px;}';
        css += '.__preset_btn:hover{background:#d2e3fc;}';
        css += '.__fmt_tabs{display:flex;gap:8px;margin-bottom:12px;flex-wrap:wrap;}';
        css += '.__fmt_tab{padding:7px 18px;border:2px solid #ddd;border-radius:6px;';
        css += 'background:#fff;cursor:pointer;font-size:13px;transition:all .15s;}';
        css += '.__fmt_tab:hover{border-color:#90caf9;}';
        css += '.__fmt_tab.__sel{border-color:#0078d4;background:#e3f2fd;font-weight:600;}';
        css += '.__chk_grid{display:flex;flex-wrap:wrap;gap:6px 14px;}';
        css += '.__chk_grid label{display:flex;align-items:center;font-size:13px;';
        css += 'cursor:pointer;white-space:nowrap;color:#444;}';
        css += '.__chk_grid input[type=checkbox]{margin-right:4px;}';
        css += '.__status{font-size:12px;color:#888;margin-top:8px;}';
        css += '.__p_foot{display:flex;justify-content:flex-end;gap:10px;';
        css += 'padding:12px 20px;border-top:1px solid #e0e0e0;background:#f8f9fa;border-radius:0 0 10px 10px;}';
        css += '.__btn{padding:8px 22px;border:none;border-radius:5px;';
        css += 'font-size:14px;cursor:pointer;}';
        css += '.__btn_cancel{background:#e0e0e0;color:#333;}';
        css += '.__btn_cancel:hover{background:#d0d0d0;}';
        css += '.__btn_export{background:#0078d4;color:#fff;}';
        css += '.__btn_export:hover{background:#005fa3;}';
        var style = document.createElement('style');
        style.textContent = css;
        document.head.appendChild(style);
    }

    function createUI() {
        if (panelCreated) return;
        panelCreated = true;

        $btn = document.createElement('button');
        $btn.id = '__scut_export_btn';
        $btn.innerHTML = '<span>导出课表</span><span class="__scut_dot"></span>';
        document.body.appendChild($btn);

        $overlay = document.createElement('div');
        $overlay.id = '__scut_export_overlay';
        document.body.appendChild($overlay);

        $panel = document.createElement('div');
        $panel.id = '__scut_export_panel';

        var basicHtml = '', extHtml = '';
        for (var i = 0; i < FIELDS.length; i++) {
            var f = FIELDS[i];
            var checked = f.defaultOn ? 'checked' : '';
            var lbl = '<label><input type="checkbox" data-field="' + f.key + '" ' + checked + '> ' + f.label + '</label>';
            if (f.group === 'basic') basicHtml += lbl;
            else extHtml += lbl;
        }

        var panelHtml = '';
        panelHtml += '<div class="__p_head"><h3>导出课表</h3><button class="__p_close" id="__scut_pclose">&times;</button></div>';
        panelHtml += '<div class="__p_body">';

        panelHtml += '<div class="__sec">';
        panelHtml += '<div class="__sec_title">导出格式</div>';
        panelHtml += '<div class="__fmt_tabs">';
        panelHtml += '<div class="__fmt_tab __sel" data-fmt="json">JSON</div>';
        panelHtml += '<div class="__fmt_tab" data-fmt="csv">CSV</div>';
        panelHtml += '<div class="__fmt_tab" data-fmt="ical">iCal (.ics)</div>';
        panelHtml += '<div class="__fmt_tab" data-fmt="md">Markdown (.md)</div>';
        panelHtml += '</div></div>';

        panelHtml += '<div class="__sec">';
        panelHtml += '<div class="__sec_title">基础字段 <span><button class="__preset_btn" data-preset="basic_all">全选</button><button class="__preset_btn" data-preset="basic_none">取消</button></span></div>';
        panelHtml += '<div class="__chk_grid" id="__scut_basic">' + basicHtml + '</div></div>';

        panelHtml += '<div class="__sec">';
        panelHtml += '<div class="__sec_title">扩展字段 <span><button class="__preset_btn" data-preset="ext_all">全选</button><button class="__preset_btn" data-preset="ext_none">取消</button></span></div>';
        panelHtml += '<div class="__chk_grid" id="__scut_ext">' + extHtml + '</div></div>';

        panelHtml += '<div class="__status" id="__scut_status">等待课表数据加载...</div>';
        panelHtml += '</div>';

        panelHtml += '<div class="__p_foot">';
        panelHtml += '<button class="__btn __btn_cancel" id="__scut_pcancel">取消</button>';
        panelHtml += '<button class="__btn __btn_export" id="__scut_pexport">导出</button>';
        panelHtml += '</div>';

        $panel.innerHTML = panelHtml;
        document.body.appendChild($panel);

        $status = document.getElementById('__scut_status');

        var closeFn = function() {
            $overlay.style.display = 'none';
            $panel.style.display = 'none';
        };

        document.getElementById('__scut_pclose').onclick = closeFn;
        document.getElementById('__scut_pcancel').onclick = closeFn;
        $overlay.onclick = closeFn;

        $btn.onclick = function() {
            $overlay.style.display = 'block';
            $panel.style.display = 'flex';
            if (dataReady) {
                $status.textContent = '已捕获 ' + courseData.length + ' 条课程数据';
                $status.style.color = '#4caf50';
            } else {
                $status.textContent = '等待课表数据加载...请先查询课表';
                $status.style.color = '#f44336';
            }
        };

        var tabs = $panel.querySelectorAll('.__fmt_tab');
        for (var t = 0; t < tabs.length; t++) {
            tabs[t].onclick = function() {
                for (var j = 0; j < tabs.length; j++) tabs[j].classList.remove('__sel');
                this.classList.add('__sel');
            };
        }

        var presets = $panel.querySelectorAll('.__preset_btn');
        for (var p = 0; p < presets.length; p++) {
            presets[p].onclick = function() {
                var preset = this.getAttribute('data-preset');
                var containerId = preset.indexOf('basic') >= 0 ? '__scut_basic' : '__scut_ext';
                var checked = preset.indexOf('_all') >= 0;
                var boxes = document.getElementById(containerId).querySelectorAll('input[type=checkbox]');
                for (var b = 0; b < boxes.length; b++) boxes[b].checked = checked;
            };
        }

        document.getElementById('__scut_pexport').onclick = function() {
            if (!dataReady || courseData.length === 0) {
                alert('暂无课表数据，请先查询课表！');
                return;
            }

            var selectedFmt = 'json';
            var fmtTabs = $panel.querySelectorAll('.__fmt_tab');
            for (var fi = 0; fi < fmtTabs.length; fi++) {
                if (fmtTabs[fi].classList.contains('__sel')) {
                    selectedFmt = fmtTabs[fi].getAttribute('data-fmt');
                    break;
                }
            }

            var selectedFields = [];
            var allBoxes = $panel.querySelectorAll('.__chk_grid input[type=checkbox]');
            for (var bi = 0; bi < allBoxes.length; bi++) {
                if (allBoxes[bi].checked) {
                    var key = allBoxes[bi].getAttribute('data-field');
                    for (var fk = 0; fk < FIELDS.length; fk++) {
                        if (FIELDS[fk].key === key) {
                            selectedFields.push(FIELDS[fk]);
                            break;
                        }
                    }
                }
            }

            if (selectedFields.length === 0) {
                alert('请至少选择一个导出字段！');
                return;
            }

            var semName = '';
            if (studentInfo) {
                semName = (studentInfo.XNMC || '').replace(/\s/g, '') + '_' + (studentInfo.XQMMC || '') + '学期';
            }
            var baseName = '课表_' + (semName || 'export');

            if (selectedFmt === 'json') {
                var jsonData = [];
                for (var ji = 0; ji < courseData.length; ji++) {
                    var obj = {};
                    for (var jf = 0; jf < selectedFields.length; jf++) {
                        obj[selectedFields[jf].label] = getVal(courseData[ji], selectedFields[jf].key);
                    }
                    jsonData.push(obj);
                }
                var result = { semester: semName.replace(/_/g, ' '), exportTime: new Date().toLocaleString(), courses: jsonData };
                download(JSON.stringify(result, null, 2), baseName + '.json', 'application/json;charset=utf-8');
            } else if (selectedFmt === 'csv') {
                var bom = '\uFEFF';
                var csvLines = [];
                var csvHeaders = [];
                for (var ch = 0; ch < selectedFields.length; ch++) csvHeaders.push(escapeCsv(selectedFields[ch].label));
                csvLines.push(csvHeaders.join(','));
                for (var ci = 0; ci < courseData.length; ci++) {
                    var csvRow = [];
                    for (var cf = 0; cf < selectedFields.length; cf++) {
                        csvRow.push(escapeCsv(getVal(courseData[ci], selectedFields[cf].key)));
                    }
                    csvLines.push(csvRow.join(','));
                }
                download(bom + csvLines.join('\r\n'), baseName + '.csv', 'text/csv;charset=utf-8');
            } else if (selectedFmt === 'ical') {
                download(buildIcal(), baseName + '.ics', 'text/calendar;charset=utf-8');
            } else if (selectedFmt === 'md') {
                download(buildMarkdown(selectedFields), baseName + '.md', 'text/markdown;charset=utf-8');
            }

            closeFn();
        };
    }

    function showDataReady() {
        if (!panelCreated) {
            setTimeout(showDataReady, 200);
            return;
        }
        var dot = $btn.querySelector('.__scut_dot');
        if (dot) dot.style.display = 'inline-block';
        if ($status) {
            $status.textContent = '已捕获 ' + courseData.length + ' 条课程数据';
            $status.style.color = '#4caf50';
        }
    }

    function attach() {
        injectStyles();
        createUI();

        if (typeof jQuery === 'undefined') {
            console.warn('[SCUT Export] jQuery not found');
            return;
        }

        var origAjax = jQuery.ajax;
        jQuery.ajax = function(settings) {
            var origSuccess = settings.success;
            settings = settings || {};
            var url = settings.url || '';
            if (url.indexOf('xskbcx_cxXsgrkb') >= 0) {
                settings.success = function(data) {
                    if (data && data.kbList) {
                        courseData = data.kbList;
                        studentInfo = data.xsxx || null;
                        dataReady = true;
                        showDataReady();
                        console.log('[SCUT Export] Captured', courseData.length, 'courses');
                    }
                    if (origSuccess) origSuccess.apply(this, arguments);
                };
            }
            return origAjax.call(this, settings);
        };

        jQuery.ajax.apply = Function.prototype.apply;
    }

    function init() {
        attach();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
