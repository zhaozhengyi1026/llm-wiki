"""Exercise the workstation in Chromium against a disposable in-memory database."""
import argparse
from datetime import datetime
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory
from uuid import uuid4

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SERVER = """
import { createWikiServer } from './server.js';
import { openWiki, WikiError } from './src/wiki.js';
const configured = process.argv[1] === 'progress';
let failed = false;
const wiki = openWiki(':memory:', { configured, name: configured ? 'progress-test' : '', async ask(system, input, onUsage) {
    onUsage?.({ prompt_tokens: 30, completion_tokens: 12, total_tokens: 42 }, { amount: 0.00012, currency: 'CNY', estimated: false });
    if (system.startsWith('用通用知识')) {
        await new Promise(resolve => setTimeout(resolve, 900));
        return { answer: [input.question, '', '```python', 'def bubble_sort(values):', '    for i in range(len(values) - 1, 0, -1):', '        for j in range(i):', '            if values[j] > values[j + 1]:', '                values[j], values[j + 1] = values[j + 1], values[j]', '    return values', '```'].join('\\n') };
    }
    if (input.question === '冒泡排序代码') return { answer: '' };
    if (input.excerpts) {
        await new Promise(resolve => setTimeout(resolve, 400));
        return { translations: input.excerpts.map(() => '社区报告用于全局搜索。') };
    }
    if (input.title && input.passages) return { facts: [{ name: 'Global Search', type: 'method', kind: 'definition',
        value: 'Global Search uses community reports.', passage: 1, quote: input.passages[0].text.trim().slice(0, 35) }] };
    if (input.lines) return { supported: true, keep: [1], issues: [] };
    await new Promise(resolve => setTimeout(resolve, 2300));
    if (input.question.includes('retry') && !failed) {
        failed = true;
        throw new WikiError('Model timed out.', 502);
    }
    if (input.question.includes('Markdown specimen')) return { answer: [
        '```markdown', '## Markdown preview', '', '| Method | Evidence | Comparison notes |',
        '| --- | ---: | --- |', '| GraphRAG | 3 [1] | Several independent source passages support this comparison. This longer cell must wrap inside the answer column on a small screen. |',
        '', 'GraphRAG 的全局搜索以**社区报告（community reports）**为证据。[1]',
        '', '> Community reports. [1]', '', '1. Search', '   - Open source [1]', '', '```js',
        'const example = rows[99];', '```', '', '$x^2$', '```'
    ].join('\\n') };
    return { answer: 'GraphRAG Global Search uses community reports.[1]' };
}}, undefined, { sourceFolder: process.argv[2] });
wiki.seed();
if (configured) {
    const source = wiki.snapshot().sources.find(row => row.title === 'GraphRAG Global Search');
    wiki.entries.enqueue([source.id]);
    await wiki.entries.run(1);
}
const server = createWikiServer(wiki);
server.listen(0, '127.0.0.1', () => console.log(server.address().port));
"""


def check_team_drafts(base, browser):
    page = browser.new_page()
    try:
        page.route(base + '/api/state', lambda route: route.fulfill(json={
            'workspace': 'team', 'role': 'viewer', 'sources': [], 'pages': [], 'activity': [], 'model': False
        }))
        page.goto(base)
        page.locator('#question').fill('private team draft')
        assert 'private team draft' not in page.evaluate('JSON.stringify(sessionStorage)')
        page.reload()
        expect(page.locator('#question')).to_have_value('')
    finally:
        page.close()


def test_browser(base, browser, output):
    check_team_drafts(base, browser)
    page = browser.new_page(viewport={'width': 1440, 'height': 1080}, accept_downloads=True)
    page.set_default_timeout(8000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda message: errors.append(message.text) if message.type == 'error' else None)
    page.add_init_script('''window.downloads = 0;
    Object.defineProperty(window, "Translator", { configurable: true, value: {
        availability: async () => window.installed ? 'available' : 'downloadable',
        create: async ({sourceLanguage, targetLanguage, monitor}) => {
            if (++window.downloads === 1) throw new Error('download failed');
            const events = new EventTarget();
            monitor(events);
            events.dispatchEvent(Object.assign(new Event('downloadprogress'), { loaded: 0.42 }));
            await new Promise(resolve => { window.finishDownload = resolve });
            window.installed = true;
            return { destroy: () => window.released = true, translate: async () => sourceLanguage + '-' + targetLanguage + ' 本地译文' };
        }
    }})''')
    page.goto(base)
    expect(page.locator('#home-title')).to_contain_text('知识工作台')
    expect(page.locator('#question')).to_be_visible()
    expect(page.locator('#sidebar')).not_to_be_visible()
    page.get_by_role('button', name='打开导航').click()
    expect(page.locator('#sidebar a[href="#sources"]')).to_have_text('资料库')
    expect(page.locator('#sidebar a[href="#models"]')).to_have_count(0)
    page.get_by_role('button', name='收起侧栏').click()
    expect(page.locator('#sidebar')).not_to_be_visible()
    page.get_by_role('button', name='打开导航').click()
    expect(page.locator('#sidebar')).to_be_visible()
    page.keyboard.press('Escape')
    expect(page.locator('#sidebar')).not_to_be_visible()
    expect(page.locator('.ai-note')).to_contain_text('AI 生成内容')
    assert page.locator('body').evaluate('el => ["Geist", "Microsoft YaHei UI"].every(font => getComputedStyle(el).fontFamily.includes(font))')
    assert page.locator('body').evaluate('el => parseFloat(getComputedStyle(el).fontSize) >= 18')
    if output:
        page.screenshot(path=output / 'workstation.png', full_page=False)
    expect(page.locator('html')).to_have_attribute('data-theme', 'light')
    expect(page.get_by_role('button', name='切换到深色风格')).to_be_visible()
    expect(page.locator('.shelves a').first).to_be_visible()
    page.wait_for_function('''() => {
        const el = document.querySelector('.panorama canvas');
        return el?.getContext('2d').getImageData(0, 0, el.width, el.height).data.some((v, i) => i % 4 === 3 && v > 0);
    }''')
    if output:
        page.screenshot(path=output / 'workstation-light.png', full_page=False)
    page.get_by_role('button', name='切换到深色风格').click()
    expect(page.locator('html')).to_have_attribute('data-theme', 'dark')
    page.reload()
    expect(page.get_by_role('button', name='切换到浅色风格')).to_be_visible()
    for tab in ('sources', 'pages', 'graph'):
        navigation = '#masthead-links' if tab == 'sources' else '#sidebar'
        page.locator(f'{navigation} a[href="#{tab}"]').click()
        expect(page.locator('#main')).to_have_attribute('data-route', tab)
        expect(page.get_by_role('button', name='切换到浅色风格')).to_be_visible()
    page.get_by_role('button', name='切换到浅色风格').click()
    expect(page.locator('html')).to_have_attribute('data-theme', 'light')
    page.locator('#sidebar a[href="#home"]').last.click()
    page.get_by_text('检索与引用设置', exact=True).click()
    page.get_by_role('link', name='模型配置', exact=True).click()
    expect(page.get_by_role('heading', name='等待接入模型')).to_be_visible()
    expect(page.get_by_role('heading', name='LLM 在 Wiki 里做什么')).to_be_visible()
    if output:
        page.screenshot(path=output / 'model-connect.png', full_page=False)
    page.locator('#sidebar a[href="#home"]').last.click()

    page.get_by_role('button', name='打开导航').click()
    page.locator('#sidebar a[href="#overview"]').click()
    cards = page.locator('.overview-grid > article')
    first, neighbor = cards.nth(0), cards.nth(1)
    expect(neighbor).to_be_visible()
    neighbor_before = neighbor.bounding_box()
    disclosure = first.locator('details').last
    disclosure.locator('summary').click()
    expect(disclosure.locator('.overview-refs')).to_be_visible()
    assert neighbor.bounding_box() == neighbor_before
    assert disclosure.locator('.overview-refs').evaluate('el => el.scrollHeight > el.clientHeight')
    disclosure.locator('summary').click()
    assert neighbor.bounding_box() == neighbor_before
    page.locator('#sidebar a[href="#home"]').last.click()

    mobile = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    mobile.goto(base)
    expect(mobile.locator('#home-title')).to_be_visible()
    expect(mobile.get_by_role('button', name='切换到深色风格')).to_be_visible()
    assert mobile.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    if output:
        mobile.screenshot(path=output / 'mobile.png', full_page=False)
    mobile.get_by_role('button', name='打开导航').click()
    mobile.get_by_role('link', name='知识图谱', exact=True).click()
    expect(mobile.get_by_role('heading', name='知识图谱', exact=True)).to_be_visible()
    expect(mobile.get_by_role('button', name='切换到深色风格')).to_be_visible()
    expect(mobile.get_by_role('button', name='放大图谱')).to_be_visible()
    assert mobile.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    if output:
        mobile.screenshot(path=output / 'graph-mobile.png', full_page=False)
    mobile.close()

    page.get_by_role('link', name='实体关系', exact=True).click()
    expect(page.locator('#map-svg')).to_be_visible()
    if output:
        page.screenshot(path=output / 'entity-graph.png', full_page=False)
    locate = page.get_by_label('定位节点')
    graph = page.locator('#map-svg')
    expect(graph).to_have_class('map-focused')
    expect(page.get_by_role('button', name='全图', exact=True)).to_have_count(0)
    expect(locate.locator('option[value=""]')).to_have_count(0)
    locate.select_option(label='Global Search')
    expect(graph).to_have_class('map-focused')
    expect(graph.locator('.is-selected .map-node-label')).to_have_text('Global Search')
    assert graph.locator('.map-node').count() <= 9
    assert graph.locator('.map-node-label span').evaluate_all("""labels => {
      const boxes = labels.map(label => label.getBoundingClientRect());
      return boxes.every((a, i) => boxes.slice(i + 1).every(b =>
        a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top
      ));
    }""")
    inspector = page.get_by_role('complementary', name='关系详情')
    expect(inspector.get_by_role('heading', name='Global Search')).to_be_visible()
    inspector.get_by_role('button', name='使用 → 社区报告').click()
    expect(graph.locator('.map-edge.is-picked .map-edge-label')).to_have_text('使用')
    expect(inspector.get_by_role('heading', name='Global Search → 社区报告')).to_be_visible()
    expect(inspector.get_by_role('link', name='GraphRAG Global Search')).to_be_visible()
    inspector.get_by_role('link', name='GraphRAG Global Search').click()
    expect(page.get_by_role('heading', name='GraphRAG Global Search')).to_be_visible()
    page.go_back()
    expect(inspector.get_by_role('heading', name='Global Search → 社区报告')).to_be_visible()
    page.get_by_role('button', name='放大图谱').click()
    assert 'scale(1.25)' in page.locator('#map-plane').get_attribute('transform')
    page.reload()
    expect(inspector.get_by_role('heading', name='Global Search → 社区报告')).to_be_visible()
    expect(graph.locator('.is-selected .map-node-label')).to_have_text('Global Search')
    assert 'scale(1.25)' in page.locator('#map-plane').get_attribute('transform')
    page.get_by_role('button', name='重置视野').click()
    assert 'scale(1)' in page.locator('#map-plane').get_attribute('transform')
    project_tab = page.get_by_role('link', name='项目与主题', exact=True)
    project_tab.click()
    expect(project_tab).to_have_attribute('aria-current', 'page')
    page.get_by_label('资料集合', exact=True).select_option(label='GraphRAG')
    expect(inspector.get_by_role('heading', name='GraphRAG', exact=True)).to_be_visible()
    page.reload()
    expect(inspector.get_by_role('heading', name='GraphRAG', exact=True)).to_be_visible()
    expect(page.get_by_label('资料集合', exact=True)).to_have_value('GraphRAG')
    if output:
        page.screenshot(path=output / 'project-graph.png', full_page=False)
    page.get_by_role('link', name='主题共现', exact=True).click()
    expect(page.get_by_text('两种主题在同一份资料中出现时连线', exact=False)).to_be_visible()
    expect(page.locator('#map-svg')).to_be_visible()
    if output:
        page.screenshot(path=output / 'topic-graph.png', full_page=False)
    page.locator('#sidebar a[href="#sources"]').click()
    expect(page.locator('.source-row')).to_have_count(24)
    page.evaluate('window.scrollTo(0, document.documentElement.scrollHeight)')
    assert page.evaluate('scrollY > 0')
    page.locator('#sidebar a[href="#pages"]').click()
    expect(page.get_by_role('heading', name='知识页', exact=True)).to_be_visible()
    assert page.evaluate('scrollY === 0')
    page.locator('[data-filter="topic"]').click()
    page.locator('#list-filter').fill('GraphRAG')
    page.reload()
    expect(page.locator('[data-filter="topic"]')).to_have_attribute('aria-pressed', 'true')
    expect(page.locator('#list-filter')).to_have_value('GraphRAG')
    page.locator('#list-filter').fill('')
    page.locator('[data-filter="all"]').click()
    position = page.evaluate('() => { scrollTo(0, 250); return scrollY; }')
    assert position > 0
    page.reload()
    expect(page.locator('.result-total')).to_be_visible()
    assert page.evaluate('scrollY') == position
    page.locator('#sidebar a[href="#sources"]').click()
    expect(page.locator('.source-row')).to_have_count(24)
    assert page.evaluate('scrollY === 0')
    expect(page.get_by_role('navigation', name='资料分类').get_by_role('link', name='全部集合 426')).to_be_visible()
    expect(page.locator('.source-group-title').first).to_be_visible()
    page.get_by_role('button', name='下一页').click()
    expect(page.get_by_text('第 25–48 条，共 426 条')).to_be_visible()
    page.reload()
    expect(page.get_by_text('第 25–48 条，共 426 条')).to_be_visible()
    page.get_by_role('navigation', name='资料分类').get_by_role('link', name='GraphRAG 22').click()
    expect(page.locator('.source-row')).to_have_count(22)
    topic = page.get_by_label('资料主题', exact=True)
    topic_value = topic.locator('option[value^="tag:"]').first.get_attribute('value')
    topic.select_option(topic_value)
    page.locator('#list-filter').fill('Global')
    page.reload()
    expect(topic).to_have_value(topic_value)
    expect(page.locator('#list-filter')).to_have_value('Global')
    topic.select_option('')
    page.locator('#list-filter').fill('')
    page.locator('#sidebar a[href="#home"]').last.click()

    page.get_by_role('button', name='GraphRAG 的全局搜索用什么证据？').click()
    page.get_by_role('button', name='开始查询').click()
    expect(page.get_by_role('article', name='检索到的证据')).to_be_visible()
    page.locator('#answer-sources [data-evidence-tab]').first.click()
    card = page.locator('#answer-sources [data-local-excerpt]').first
    expect(card).to_contain_text('翻译功能不可用')
    card.get_by_role('link', name='模型设置').click()
    expect(page.get_by_role('button', name='下载语言包')).to_be_visible()
    assert page.evaluate('window.downloads') == 0
    page.get_by_role('button', name='下载语言包').click()
    page.get_by_role('button', name='重试下载').click()
    expect(page.get_by_role('progressbar')).to_have_attribute('value', '42')
    page.get_by_role('link', name='返回引用资料').click()
    expect(card).to_contain_text('等待语言包下载中')
    page.evaluate('window.finishDownload()')
    expect(page.locator('#toast')).to_contain_text('英中语言包已就绪')
    assert page.evaluate('window.downloads') == 2
    page.get_by_role('button', name='本地翻译（英译中）').first.click()
    expect(page.locator('#answer-sources .citation-translation').first).to_contain_text('en-zh 本地译文')
    page.evaluate("location.hash = 'models'")
    page.get_by_text('卸载语言包', exact=True).click()
    page.wait_for_function('window.released === true')
    expect(page.locator('.pack-removal code')).to_have_text('chrome://on-device-translation-internals/')
    page.evaluate("window.installed = false; document.dispatchEvent(new Event('visibilitychange'))")
    expect(page.get_by_role('button', name='下载语言包')).to_be_visible()
    page.get_by_role('link', name='返回引用资料').click()
    expect(card).to_contain_text('未下载语言包')
    assert page.evaluate('window.downloads') == 2
    page.get_by_role('link', name='打开引用段落').first.click()
    expect(page.get_by_role('heading', name='引用段落', exact=True)).to_be_visible()
    page.go_back()
    page.get_by_text('相关综合页', exact=True).click()
    expect(page.get_by_role('link', name='GraphRAG 查询方式：Local、Global 和 DRIFT')).to_be_visible()
    page.get_by_role('link', name='GraphRAG 查询方式：Local、Global 和 DRIFT').click()
    expect(page.get_by_role('heading', name='综合回答')).to_be_visible()
    page.get_by_role('link', name='[2] GraphRAG Global Search').click()
    expect(page.get_by_role('heading', name='中文编译笔记')).to_be_visible()
    expect(page.get_by_text('原件 SHA-256')).to_be_visible()
    with page.expect_download() as original:
        page.get_by_role('link', name='下载归档原件').click()
    assert original.value.suggested_filename == 'graphrag-08.md'
    page.get_by_role('link', name='阅读来源页').click()
    page.get_by_label('我的笔记').fill('复查 [[GraphRAG]] 主题。')
    page.get_by_role('button', name='保存笔记').click()
    expect(page.get_by_role('status')).to_have_text('笔记已保存。')
    expect(page.get_by_role('link', name='GraphRAG', exact=True)).to_be_visible()
    page.keyboard.press('Control+k')
    page.get_by_role('searchbox', name='搜索资料或知识页标题').fill('向量存储')
    expect(page.get_by_role('dialog').get_by_role('link').first).to_contain_text('向量存储')
    page.keyboard.press('Escape')
    expect(page.get_by_role('dialog')).to_be_hidden()
    page.get_by_role('button', name='导入资料').click()
    page.locator('#source-file').set_input_files({
        'name': '展览登记.txt', 'mimeType': 'text/plain', 'buffer': '展览登记用于记录实物的来源。'.encode()
    })
    expect(page.get_by_label('资料标题')).to_have_value('展览登记')
    page.get_by_label('主题（选填，逗号分隔）').fill('馆藏')
    page.get_by_role('button', name='归档资料').click()
    expect(page.get_by_role('heading', name='展览登记')).to_be_visible()
    page.locator('.nav-maintenance summary').click()
    page.get_by_role('link', name='库内检查').click()
    page.get_by_role('button', name='运行检查').click()
    expect(page.get_by_role('link', name='展览登记 待整理')).to_be_visible()
    page.get_by_role('link', name='展览登记 待整理').click()
    page.get_by_role('button', name='整理资料').click()
    expect(page.get_by_role('heading', name='资料摘录')).to_be_visible()
    page.get_by_role('link', name='库内检查').click()
    page.get_by_role('button', name='运行检查').click()
    expect(page.get_by_role('heading', name='结构检查通过')).to_be_visible()
    page.locator('#sidebar a[href="#sources"]').click()
    page.get_by_role('searchbox', name='筛选标题或主题').fill('展览登记')
    expect(page.locator('.source-row:visible')).to_have_count(1)
    with page.expect_download() as exported:
        page.get_by_role('link', name='导出 Markdown').click()
    assert exported.value.suggested_filename == 'llm-wiki.tar.gz'
    page.get_by_role('link', name='活动记录').click()
    expect(page.get_by_role('heading', name='活动记录')).to_be_visible()
    page.get_by_role('link', name='批量导入', exact=True).click()
    page.locator('#batch-files').set_input_files({
        'name': '馆藏借阅须知.txt', 'mimeType': 'text/plain', 'buffer': '馆藏借阅遵循十四天期限。'.encode()
    })
    page.get_by_role('button', name='加入队列').click()
    expect(page.get_by_text('已入库', exact=True)).to_be_visible()
    page.get_by_role('link', name='打开资料', exact=True).click()
    expect(page.get_by_role('heading', name='馆藏借阅须知', exact=True)).to_be_visible()
    page.get_by_text('版本与有效期', exact=False).click()
    expect(page.get_by_label('版本号')).to_be_visible()
    page.get_by_role('link', name='审阅与备份', exact=True).click()
    expect(page.get_by_role('heading', name='运行指标')).to_be_visible()
    with page.expect_download() as backed_up:
        page.get_by_role('link', name='下载 SQLite 完整备份').click()
    assert backed_up.value.suggested_filename.endswith('.sqlite')
    page.get_by_role('link', name='批量导入', exact=True).click()
    page.get_by_role('button', name='预览目录变更').click()
    page.get_by_role('checkbox', name='新增 · sync-note.txt').check()
    page.get_by_role('button', name='确认同步所选文件').click()
    expect(page.get_by_text('sync-note.txt', exact=True)).to_be_visible()
    expect(page.get_by_text('已入库', exact=True)).to_have_count(2)
    captured = {'title': 'Clipped source', 'url': 'https://example.com/guide?token=example-secret#private', 'text': 'The selected browser excerpt remains associated with its original URL.'}
    clip_id = str(uuid4())
    page.goto(base + '/#clip/' + clip_id)
    page.evaluate('([id, draft]) => { sessionStorage.setItem(`llm-wiki.clip.${id}`, JSON.stringify({ ...draft, expires: Date.now() + 60000 })); window.dispatchEvent(new Event("wiki-clip-ready")); }', [clip_id, captured])
    expect(page.locator('#clip-form textarea[name=content]')).to_have_value(captured['text'])
    page.get_by_role('button', name='保存并整理').click()
    expect(page.get_by_role('heading', name=captured['title'])).to_be_visible()
    expect(page.locator('.article .prose')).to_contain_text(captured['text'])
    assert 'example-secret' not in page.content()
    assert page.evaluate('id => sessionStorage.getItem(`llm-wiki.clip.${id}`)', clip_id) is None
    assert not errors, errors


def test_query_progress(base, browser, output):
    page = browser.new_page(viewport={'width': 1440, 'height': 1080})
    page.goto(base)
    page.get_by_label('输入问题').fill('GraphRAG Global Search reports')
    page.get_by_role('button', name='开始查询').click()
    expect(page).to_have_url(base + '/#ask')
    expect(page.get_by_role('heading', name='正在等待模型回答')).to_be_visible()
    expect(page.locator('#query-early-sources').get_by_role('link', name='GraphRAG Global Search', exact=True)).to_be_visible()
    expect(page.locator('#query-elapsed')).to_have_text('已用 1 秒')
    if output:
        page.screenshot(path=output / 'query-progress.png', full_page=False)
    expect(page.get_by_role('article', name='模型回答')).to_be_visible()
    expect(page.get_by_text('已通过模型二次核验')).to_be_visible()
    page.get_by_role('link', name='引用 1：GraphRAG Global Search').click()
    expect(page.locator('#answer-sources')).to_contain_text('GraphRAG Global Search')
    expect(page).to_have_url(base + '/#ask')
    page.get_by_role('link', name='打开引用段落').click()
    expect(page.get_by_role('heading', name='引用段落', exact=True)).to_be_visible()
    page.reload()
    page.get_by_role('link', name='返回会话').click()
    expect(page.get_by_role('article', name='模型回答')).to_be_visible()
    rail = page.locator('.answer-sidebar')
    original_rail = rail.bounding_box()
    for label in ('已通过模型二次核验', '检索与引用设置'):
        summary = page.locator('.chat-thread summary').filter(has_text=label)
        summary.click()
        assert rail.bounding_box() == original_rail
        summary.click()
        assert rail.bounding_box() == original_rail
    divider = page.get_by_role('separator', name='调整回答与引用区宽度')
    divider.focus()
    page.keyboard.press('ArrowRight')
    user_rail = rail.bounding_box()
    reader = page.locator('#answer-sources')
    user_reader = reader.bounding_box()
    page.get_by_label('输入问题').fill('GraphRAG Global Search retry')
    page.get_by_role('button', name='开始查询').click()
    expect(page.get_by_role('heading', name='正在等待模型回答')).to_be_visible()
    expect(reader.get_by_text('暂无引用资料')).to_be_visible()
    assert rail.bounding_box() == user_rail and reader.bounding_box() == user_reader
    expect(page.get_by_role('heading', name='这次查询未完成')).to_be_visible()
    expect(page.locator('.query-progress-detail')).to_contain_text('等待模型回答')
    page.get_by_role('button', name='收起引用栏').click()
    page.get_by_role('button', name='重新查询').click()
    expect(page.get_by_role('heading', name='正在等待模型回答')).to_be_visible()
    expect(page.get_by_role('button', name='展开引用栏')).to_be_visible()
    expect(reader).not_to_be_visible()
    expect(page.get_by_role('article', name='模型回答')).to_be_visible()
    expect(reader).not_to_be_visible()
    page.get_by_role('button', name='展开引用栏').click()
    assert rail.bounding_box() == user_rail
    divider.dblclick()
    feedback = page.locator('.answer-sidebar').get_by_role('button', name='报告漏答、错答或引用问题')
    expect(feedback).to_be_visible()
    feedback.click()
    report = page.get_by_role('dialog', name='报告漏答、错答或引用问题')
    report.get_by_label('问题说明').fill('需要确认社区报告的引用是否匹配。')
    report.get_by_role('button', name='提交待办').click()
    expect(report).not_to_be_visible()
    expect(page.get_by_text('已加入问答反馈。')).to_be_visible()
    page.reload()
    expect(page.get_by_label('切换会话')).to_have_count(0)
    page.locator('.recent-chats [data-chat-id]').first.click()
    expect(page.get_by_role('article', name='模型回答')).to_be_visible()
    expect(page.get_by_label('切换会话')).to_have_count(0)
    previous = page.locator('.chat-history > .history-turn')
    expect(previous.locator('.chat-question')).to_have_text('GraphRAG Global Search reports')
    expect(previous.locator('.turn-reading')).to_contain_text('GraphRAG Global Search uses community reports.')
    expect(page.locator('.chat-history > details')).to_have_count(0)
    page.get_by_label('输入问题').fill('GraphRAG Global Search Markdown specimen')
    page.get_by_role('button', name='开始查询').click()
    answer = page.locator('.answer-body')
    expect(answer.get_by_role('heading', name='Markdown preview')).to_be_visible()
    expect(answer.get_by_role('table')).to_contain_text('GraphRAG')
    expect(answer.locator('blockquote')).to_contain_text('Community reports.')
    expect(answer.locator('strong')).to_have_text('社区报告（community reports）')
    expect(answer.locator('ol ul')).to_have_count(1)
    expect(answer.locator('pre code')).to_have_text('const example = rows[99];\n')
    expect(answer.locator('pre .hljs-keyword')).to_have_text('const')
    expect(answer.locator('pre .hljs-number')).to_have_text('99')
    assert answer.locator('pre').evaluate('el => getComputedStyle(el).backgroundColor') == 'rgb(13, 17, 23)'
    expect(answer.locator('math')).to_have_count(1)
    page.set_viewport_size({'width': 390, 'height': 844})
    page.locator('.mobile-answer-feedback').get_by_role('button', name='报告漏答、错答或引用问题').click()
    expect(report.get_by_label('问题说明')).to_be_focused()
    report.get_by_role('button', name='取消').click()
    expect(report).not_to_be_visible()
    answer.get_by_role('link', name='引用 1：GraphRAG Global Search').first.click()
    evidence = page.get_by_role('dialog', name='引用资料')
    expect(evidence).to_be_visible()
    expect(evidence.locator('[data-evidence-tab="1"]')).to_be_focused()
    expect(evidence.get_by_role('link', name='打开引用段落')).to_be_visible()
    evidence.get_by_role('button', name='翻译为中文').click()
    translation = evidence.locator('.evidence-excerpt + .citation-translation')
    expect(translation.get_by_role('heading', name='中文译文')).to_be_visible()
    expect(translation).to_contain_text('社区报告用于全局搜索。')
    expect(page.get_by_role('dialog')).to_have_count(1)
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    page.keyboard.press('Escape')
    expect(page.get_by_role('button', name='管理会话')).to_have_count(0)
    page.get_by_role('button', name='打开导航').click()
    page.locator('.chat-row:has([aria-current="true"]) .chat-more').click()
    page.locator('#chat-menu').get_by_role('button', name='重命名').click()
    manager = page.get_by_role('dialog', name='管理会话')
    before = manager.bounding_box()
    manager.get_by_role('button', name='删除这段对话').click()
    confirmation = page.get_by_role('dialog', name='删除这段对话？')
    expect(confirmation.get_by_role('button', name='取消')).to_be_focused()
    assert confirmation.bounding_box() == before
    confirmation.get_by_role('button', name='取消').click()
    expect(manager.get_by_role('button', name='删除这段对话')).to_be_focused()
    assert manager.bounding_box() == before
    page.keyboard.press('Escape')
    page.set_viewport_size({'width': 1440, 'height': 1080})
    if output:
        page.screenshot(path=output / 'answer-rendering.png', full_page=False)
    current = page.locator('.recent-chats [data-chat-id][aria-current=true]').get_attribute('data-chat-id')
    extra = page.request.post(base + '/api/conversations', data={'title': '临时会话'}).json()
    page.reload()
    page.locator(f'#sidebar [data-chat-id="{current}"]').click()
    recent = page.locator(f'#sidebar [data-chat-id="{extra["id"]}"]')
    recent.click(button='right')
    page.locator('#chat-menu').get_by_role('button', name='删除这段对话').click()
    expect(confirmation.get_by_text('临时会话')).to_be_visible()
    confirmation.get_by_role('button', name='取消').click()
    expect(recent).to_be_visible()
    recent.focus()
    page.keyboard.press('Shift+F10')
    page.locator('#chat-menu').get_by_role('button', name='删除这段对话').click()
    confirmation.get_by_role('button', name='确认删除').click()
    expect(recent).to_have_count(0)
    expect(page.locator(f'.recent-chats [data-chat-id="{current}"]')).to_have_attribute('aria-current', 'true')
    page.get_by_role('button', name='新会话').click()
    expect(page.get_by_role('heading', name='向资料提问')).to_be_visible()
    expect(page.get_by_label('切换会话')).to_have_count(0)
    page.locator(f'#sidebar [data-chat-id="{current}"]').click()
    expect(page.get_by_role('button', name='管理会话')).to_have_count(0)
    page.locator(f'#sidebar [data-chat-id="{current}"]').click(button='right')
    page.locator('#chat-menu').get_by_role('button', name='重命名').click()
    manager = page.get_by_role('dialog', name='管理会话')
    delete = manager.get_by_role('button', name='删除这段对话')
    expect(delete).to_be_visible()
    before = manager.bounding_box()
    delete.click()
    expect(confirmation).to_be_visible()
    assert confirmation.bounding_box() == before
    page.keyboard.press('Escape')
    expect(delete).to_be_focused()
    assert manager.bounding_box() == before
    delete.click()
    confirmation.get_by_role('button', name='确认删除').click()
    expect(confirmation).not_to_be_visible()
    expect(page.get_by_label('切换会话')).to_have_count(0)
    page.locator('.nav-maintenance summary').click()
    page.get_by_role('link', name='结构化词条', exact=True).click()
    expect(page.get_by_text('已完成 1 / 426 份资料的全部抽取批次。')).to_be_visible()
    page.get_by_role('link', name='Global Search method', exact=True).click()
    expect(page.get_by_text('Global Search uses community reports.', exact=False)).to_be_visible()
    expect(page.get_by_role('link', name='GraphRAG Global Search · 打开段落')).to_be_visible()
    page.locator('#sidebar a[href="#home"]').last.click()
    page.get_by_label('输入问题').fill('冒泡排序代码')
    page.get_by_role('button', name='开始查询').click()
    general = page.get_by_role('button', name='用通用知识回答')
    expect(general).to_be_visible()
    expect(page.locator('.answer-body code')).to_have_count(0)
    general.click()
    expect(page.get_by_role('heading', name='正在生成通用知识回答')).to_be_visible()
    general_answer = page.get_by_role('article', name='通用知识回答')
    expect(general_answer.get_by_text('模型通用知识')).to_be_visible()
    expect(general_answer.locator('code.language-python')).to_contain_text('def bubble_sort')
    expect(page.locator('#answer-sources').get_by_text('暂无引用资料')).to_be_visible()
    expect(page.get_by_role('button', name='保存为综合页')).to_have_count(0)
    page.reload()
    page.locator('.recent-chats [data-chat-id]').get_by_text('冒泡排序代码').click()
    expect(general_answer.get_by_text('模型通用知识')).to_be_visible()
    page.context.grant_permissions(['clipboard-read', 'clipboard-write'], origin=base)
    general_answer.get_by_role('button', name='复制回答').click()
    page.wait_for_function("async () => (await navigator.clipboard.readText()).includes('def bubble_sort')")
    check_turn_actions(page, general_answer, output)
    check_citation_workspace(page, base, output)
    check_latest_conversation_wins(page, base)
    check_grouped_conversations(page, base)
    page.close()


def check_turn_actions(page, answer, output):
    question = page.locator('.chat-thread > .turn-question')
    copy = question.get_by_role('button', name='复制提问')
    copy.click()
    page.wait_for_function("async () => (await navigator.clipboard.readText()) === '冒泡排序代码'")
    expect(copy).to_have_attribute('data-copied', '')
    expect(page.get_by_text('已复制到剪贴板。')).to_have_count(0)
    expect(copy).not_to_have_attribute('data-copied', '', timeout=2200)
    answer.get_by_role('button', name='消耗额度').hover()
    usage = page.get_by_role('tooltip')
    expect(usage.get_by_text('42 Token')).to_be_visible()
    expect(usage.get_by_text('0.00012', exact=False)).to_be_visible()
    expect(page.locator('dialog[open]')).to_have_count(0)
    page.keyboard.press('Escape')
    expect(usage).not_to_be_visible()
    page.evaluate("""() => {
      window.testSpeech = [];
      window.speechSynthesis.speak = utterance => window.testSpeech.push(utterance.text);
      window.speechSynthesis.cancel = () => window.testSpeech.push('stopped');
    }""")
    answer.get_by_role('button', name='朗读', exact=True).click()
    assert page.evaluate('window.testSpeech[0]').startswith('冒泡排序代码')
    answer.get_by_role('button', name='停止朗读', exact=True).click()
    assert page.evaluate('window.testSpeech.at(-1)') == 'stopped'

    answer.get_by_role('button', name='重新生成', exact=True).click()
    expect(answer.locator('.turn-status')).to_be_visible()
    expect(answer.get_by_role('button', name='重新生成', exact=True)).to_be_enabled()
    question.get_by_role('button', name='修改提问').click()
    expect(question.get_by_role('textbox', name='修改提问')).to_have_value('冒泡排序代码')
    question.get_by_role('textbox', name='修改提问').fill('冒泡排序代码及时间复杂度')
    question.get_by_role('button', name='保存并重新生成').click()
    expect(question.locator('.chat-question')).to_have_text('冒泡排序代码及时间复杂度')
    expect(answer.locator('.answer-body')).to_contain_text('冒泡排序代码及时间复杂度')
    expect(page.locator('.chat-history > .history-turn')).to_have_count(1)
    with page.expect_download() as download:
        answer.get_by_role('button', name='分享回答').click()
    exported = Path(download.value.path()).read_text(encoding='utf-8')
    assert '第 2 轮' in exported and '第 1 轮' not in exported and 'def bubble_sort' in exported
    if output:
        page.screenshot(path=output / 'turn-actions.png', full_page=False)


def check_citation_workspace(page, base, output):
    for name in ('Alpha', 'Beta'):
        title = f'CitationWindowFixture verification matrix {name}'
        body = '\n'.join([
            '| Dimension | Wide evidence column | Owner | State | Version | Details |',
            '| --- | --- | --- | --- | --- | --- |',
            f'| CitationWindowFixture verification matrix {name} | A long value that wraps without widening the column | Research | Published | 2.1 | Evidence for layout testing |'
        ])
        source = page.request.post(base + '/api/sources', data={'title': title, 'content': body})
        assert source.ok
        assert page.request.post(base + '/api/sources/' + source.json()['id'] + '/compile', data={'mode': 'local'}).ok

    page.get_by_role('button', name='新会话').click()
    page.locator('#question').fill('CitationWindowFixture verification matrix')
    page.locator('.query-modes label').filter(has_text='本地证据检索').click()
    expect(page.get_by_role('radio', name='本地证据检索')).to_be_checked()
    expect(page.get_by_role('radio', name='LLM 综合问答')).not_to_be_checked()
    page.get_by_role('button', name='开始查询').click()
    evidence = page.locator('#answer-sources')
    expect(evidence).to_be_visible()
    expect(evidence.locator('[aria-expanded=true]')).to_have_count(0)
    first_citation = evidence.locator('[data-evidence-tab="1"]')
    first_citation.click()
    expect(first_citation).to_have_attribute('aria-expanded', 'true')
    second_citation = evidence.locator('[data-evidence-tab="2"]')
    evidence.get_by_role('button', name='翻译为中文').click()
    second_citation.click()
    expect(evidence.locator('.citation-translation:visible')).to_contain_text('社区报告用于全局搜索。')
    expect(evidence.locator('.evidence-selected')).to_have_count(2)
    page.locator('#question').fill('Unsent follow-up')
    page.reload()
    expect(first_citation).to_have_attribute('aria-expanded', 'true')
    expect(second_citation).to_have_attribute('aria-expanded', 'true')
    second_citation.click()
    expect(first_citation).to_have_attribute('aria-expanded', 'true')
    expect(page.locator('#question')).to_have_value('Unsent follow-up')
    page.locator('#question').fill('')
    first_citation.click()
    expect(evidence.locator('[aria-expanded=true]')).to_have_count(0)
    page.reload()
    expect(evidence).to_be_visible()
    expect(evidence.locator('[aria-expanded=true]')).to_have_count(0)
    first_citation.click()
    table = evidence.locator('.evidence-selected .markdown-table')
    expect(table).to_be_visible()
    assert table.evaluate('el => el.scrollWidth <= el.clientWidth + 1')
    page.evaluate("window.scrollTo(0, document.documentElement.scrollHeight)")
    assert page.evaluate('scrollY === 0 && document.documentElement.scrollHeight <= innerHeight + 1')
    left = page.locator('.answer-layout .chat-content').bounding_box()
    right = page.locator('.answer-sidebar').bounding_box()
    assert abs(left['width'] - right['width']) <= 1 and right['x'] > left['x']
    divider = page.get_by_role('separator', name='调整回答与引用区宽度')
    bounds = divider.bounding_box()
    page.mouse.move(bounds['x'] + bounds['width'] / 2, bounds['y'] + 30)
    page.mouse.down()
    page.mouse.move(bounds['x'] + bounds['width'] / 2 + 80, bounds['y'] + 30, steps=5)
    page.mouse.up()
    sidebar = page.locator('.answer-sidebar')
    adjusted = sidebar.bounding_box()['width']
    assert adjusted < right['width'] - 50
    page.get_by_role('button', name='收起引用栏').click()
    expect(evidence).not_to_be_visible()
    assert page.locator('.chat-thread').bounding_box()['width'] > left['width'] + 200
    page.reload()
    page.get_by_role('button', name='展开引用栏').click()
    expect(first_citation).to_have_attribute('aria-expanded', 'true')
    assert abs(sidebar.bounding_box()['width'] - adjusted) < 1
    divider.focus()
    page.keyboard.press('ArrowLeft')
    assert sidebar.bounding_box()['width'] > adjusted
    divider.dblclick()
    assert abs(sidebar.bounding_box()['width'] - right['width']) < 1
    evidence.get_by_role('button', name='复制引用 1', exact=True).click()
    page.wait_for_function("async () => (await navigator.clipboard.readText()).includes('| Dimension |')")
    evidence.get_by_role('button', name='放大引用 1', exact=True).click()
    evidence.get_by_role('button', name='放大引用 2', exact=True).click()
    first = page.locator('[data-citation-window="1"]')
    second = page.locator('[data-citation-window="2"]')
    expect(first.locator('table')).to_be_visible()
    expect(second.locator('table')).to_be_visible()
    before = first.bounding_box()
    assert before['x'] + before['width'] <= second.bounding_box()['x']
    handle = first.locator('.citation-drag').bounding_box()
    page.mouse.move(handle['x'] + 28, handle['y'] + 9)
    page.mouse.down()
    page.mouse.move(handle['x'] + 64, handle['y'] + 33, steps=4)
    page.mouse.up()
    assert first.bounding_box()['x'] >= before['x'] + 30
    size = first.bounding_box()['width']
    first.get_by_role('button', name='最大化').click()
    assert first.bounding_box()['width'] > size
    expect(second).to_have_count(1)
    first.get_by_role('button', name='还原').click()
    assert first.bounding_box()['width'] == size
    if output:
        page.screenshot(path=output / 'citation-windows.png', full_page=False)
    first.get_by_role('button', name='关闭', exact=True).click()
    expect(first).to_have_count(0)
    expect(second).to_be_visible()


def check_latest_conversation_wins(page, base):
    buttons = page.locator('.recent-chats [data-chat-id]')
    active_id = page.locator('.recent-chats [data-chat-id][aria-current="true"]').get_attribute('data-chat-id')
    first = buttons.nth(0)
    second = buttons.nth(1)
    first_id = first.get_attribute('data-chat-id')
    second_id = second.get_attribute('data-chat-id')
    path = base + '/api/conversations/' + first_id
    held = []

    def delay(route):
        held.append((route, route.fetch()))

    page.route(path, delay)
    try:
        with page.expect_request(lambda request: request.url == path):
            first.click()
        second.click()
        selected = page.locator(f'[data-chat-id="{second_id}"]')
        expect(selected).to_have_attribute('aria-current', 'true')
        assert held, 'The earlier response must be held while the second conversation is selected'
        route, response = held.pop()
        route.fulfill(response=response)
        page.wait_for_timeout(150)
        expect(selected).to_have_attribute('aria-current', 'true')
        assert page.evaluate('sessionStorage.getItem("llm-wiki.active-chat")') == second_id
    finally:
        page.unroute(path, delay)
    page.locator(f'[data-chat-id="{active_id}"]').click()
    expect(page.locator(f'[data-chat-id="{active_id}"]')).to_have_attribute('aria-current', 'true')


def check_grouped_conversations(page, base):
    current = page.locator('#sidebar [data-chat-id][aria-current=true]').get_attribute('data-chat-id')
    page.locator('#sidebar a[href="#home"]').last.click()
    page.get_by_role('button', name='打开导航').click()
    saved = page.locator(f'#sidebar [data-chat-id="{current}"]')
    saved.click(button='right')
    menu = page.locator('#chat-menu')
    with page.expect_download() as download:
        menu.get_by_role('button', name='分享', exact=True).click()
    assert download.value.suggested_filename.endswith('.md')
    body = Path(download.value.path()).read_text(encoding='utf-8')
    assert 'CitationWindowFixture verification matrix' in body
    assert '### 用户问题' in body and '### 引用资料' in body and '| Dimension |' in body
    previous_count = page.locator('.recent-chats [data-chat-id]').count()

    new_ids = page.evaluate("""async () => {
      const ids = [];
      for (let i = 0; i < 100; i++) {
        const response = await fetch('/api/conversations', {method: 'POST', headers: {'content-type':'application/json'},
            body: JSON.stringify({title: 'Scroll fixture ' + i + ' with an intentionally long title'})});
        ids.push((await response.json()).id);
      }
      return ids;
    }""")

    def group_dates(route):
        if route.request.method != 'GET':
            route.continue_()
            return
        response = route.fetch()
        payload = response.json()
        for item in payload['conversations']:
            if item['id'] in new_ids:
                index = new_ids.index(item['id'])
                item['updated'] = ['2026-08-05T12:00:00Z', '2026-12-09T12:00:00Z',
                                   '2026-12-06T12:00:00Z', '2026-11-23T12:00:00Z'][index % 4]
            else:
                item['updated'] = '2026-12-10T12:00:00Z'
        route.fulfill(response=response, json=payload)

    page.clock.set_fixed_time(datetime.fromisoformat('2026-12-10T12:00:00+00:00'))
    page.route(base + '/api/conversations', group_dates)
    page.reload()
    page.get_by_role('button', name='打开导航').click()
    expect(page.locator('.recent-chats [data-chat-id]')).to_have_count(previous_count + 100)
    for group in ('今天', '昨天', '7 天内', '30 天内', '2026.8'):
        expect(page.locator('#chat-scroll').get_by_role('heading', name=group, exact=True)).to_have_count(1)
    assert page.locator('#chat-scroll').evaluate('el => el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth + 1')
    page.locator('.recent-heading').get_by_role('button', name='多选', exact=True).click()
    actions = page.locator('.chat-selection-actions')
    pin = actions.get_by_role('button', name='置顶', exact=True)
    delete = actions.get_by_role('button', name='删除', exact=True)
    expect(pin).to_be_disabled()
    expect(delete).to_be_disabled()
    page.locator(f'[data-chat-check="{new_ids[-1]}"]').check()
    page.locator(f'[data-chat-check="{new_ids[-2]}"]').check()
    expect(pin).to_be_enabled()
    expect(delete).to_be_enabled()
    pin.click()
    expect(page.locator('#chat-scroll').get_by_role('heading', name='置顶', exact=True)).to_be_visible()
    page.locator('.recent-heading').get_by_role('button', name='多选', exact=True).click()
    page.locator(f'[data-chat-check="{new_ids[-1]}"]').check()
    page.locator(f'[data-chat-check="{new_ids[-2]}"]').check()
    delete.click()
    page.get_by_role('dialog').get_by_role('button', name='确认删除').click()
    expect(page.locator('.recent-chats [data-chat-id]')).to_have_count(previous_count + 98)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--chrome', help='Path to a Chromium-based browser executable')
    parser.add_argument('--screenshots', type=Path)
    args = parser.parse_args()
    output = args.screenshots.resolve() if args.screenshots else None
    if output:
        output.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=args.chrome, headless=True)
        for mode, check in [('wiki', test_browser), ('progress', test_query_progress)]:
            with TemporaryDirectory(prefix="wiki-browser-inbox-") as inbox:
                (Path(inbox) / "sync-note.txt").write_text("This document was discovered by directory sync.", encoding="utf-8")
                server = subprocess.Popen(['node', '--input-type=module', '-e', SERVER, mode, inbox], cwd=ROOT, stdout=subprocess.PIPE, text=True)
                try:
                    port = int(server.stdout.readline().strip())
                    check(f'http://127.0.0.1:{port}', browser, output)
                finally:
                    server.terminate()
                    server.wait(timeout=10)
        browser.close()
    print('Desktop and mobile browser checks passed.')


if __name__ == '__main__':
    main()
