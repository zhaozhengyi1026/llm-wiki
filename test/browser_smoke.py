"""Exercise the workstation in Chromium against a disposable in-memory database."""
import argparse
from pathlib import Path
import subprocess

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]
SERVER = """
import { createWikiServer } from './server.js';
import { openWiki, WikiError } from './wiki.js';
const configured = process.argv[1] === 'progress';
let failed = false;
const wiki = openWiki(':memory:', { configured, name: configured ? 'progress-test' : '', async ask(system, input) {
    await new Promise(resolve => setTimeout(resolve, 2300));
    if (input.question.includes('retry') && !failed) {
        failed = true;
        throw new WikiError('Model timed out.', 502);
    }
    return { answer: 'GraphRAG Global Search uses community reports.[1]' };
}});
wiki.seed();
const server = createWikiServer(wiki);
server.listen(0, '127.0.0.1', () => console.log(server.address().port));
"""


def test_browser(base, browser, output):
    page = browser.new_page(viewport={'width': 1440, 'height': 1080}, accept_downloads=True)
    page.set_default_timeout(8000)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.on('console', lambda message: errors.append(message.text) if message.type == 'error' else None)
    page.goto(base)
    expect(page.get_by_role('heading', name='今天想查什么？')).to_be_visible()
    expect(page.get_by_role('heading', name='专题导读')).to_be_visible()
    expect(page.get_by_role('link', name='426 份资料')).to_be_visible()
    assert page.locator('body').evaluate('el => getComputedStyle(el).fontFamily.includes("SimSun")')
    assert page.locator('body').evaluate('el => parseFloat(getComputedStyle(el).fontSize) >= 18')
    if output:
        page.screenshot(path=output / 'workstation.png', full_page=False)
    page.get_by_role('link', name='模型接入', exact=True).click()
    expect(page.get_by_role('heading', name='等待接入模型')).to_be_visible()
    expect(page.get_by_role('heading', name='LLM 在 Wiki 里做什么')).to_be_visible()
    if output:
        page.screenshot(path=output / 'model-connect.png', full_page=False)
    page.locator('#sidebar a[href="#home"]').last.click()

    mobile = browser.new_page(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    mobile.goto(base)
    expect(mobile.get_by_role('heading', name='今天想查什么？')).to_be_visible()
    assert mobile.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    if output:
        mobile.screenshot(path=output / 'mobile.png', full_page=False)
    mobile.get_by_role('button', name='打开导航').click()
    mobile.get_by_role('link', name='知识图谱', exact=True).click()
    expect(mobile.get_by_role('heading', name='知识图谱', exact=True)).to_be_visible()
    expect(mobile.get_by_role('button', name='放大图谱')).to_be_visible()
    assert mobile.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    if output:
        mobile.screenshot(path=output / 'graph-mobile.png', full_page=False)
    mobile.close()

    page.get_by_role('link', name='实体关系 追踪实体、方法与产物').click()
    expect(page.locator('#map-svg')).to_be_visible()
    if output:
        page.screenshot(path=output / 'entity-graph.png', full_page=False)
    page.get_by_label('定位节点').select_option(label='Global Search')
    inspector = page.get_by_role('complementary', name='关系详情')
    expect(inspector.get_by_role('heading', name='Global Search')).to_be_visible()
    inspector.get_by_role('button', name='使用 → 社区报告').click()
    expect(inspector.get_by_role('heading', name='Global Search → 社区报告')).to_be_visible()
    expect(inspector.get_by_role('link', name='GraphRAG Global Search')).to_be_visible()
    inspector.get_by_role('link', name='GraphRAG Global Search').click()
    expect(page.get_by_role('heading', name='GraphRAG Global Search')).to_be_visible()
    page.go_back()
    expect(inspector.get_by_role('heading', name='Global Search → 社区报告')).to_be_visible()
    page.get_by_role('button', name='放大图谱').click()
    assert 'scale(1.25)' in page.locator('#map-plane').get_attribute('transform')
    page.get_by_role('button', name='重置视野').click()
    assert 'scale(1)' in page.locator('#map-plane').get_attribute('transform')
    page.get_by_role('link', name='项目与主题', exact=True).click()
    page.get_by_label('资料集合', exact=True).select_option(label='GraphRAG')
    expect(inspector.get_by_role('heading', name='GraphRAG', exact=True)).to_be_visible()
    if output:
        page.screenshot(path=output / 'project-graph.png', full_page=False)
    page.get_by_role('button', name='全图', exact=True).click()
    expect(inspector.get_by_role('heading', name='浏览关系')).to_be_visible()
    page.get_by_role('link', name='主题共现', exact=True).click()
    expect(page.get_by_text('两种主题在同一份资料中出现时连线', exact=False)).to_be_visible()
    expect(page.locator('#map-svg')).to_be_visible()
    if output:
        page.screenshot(path=output / 'topic-graph.png', full_page=False)
    page.locator('#sidebar a[href="#sources"]').click()
    expect(page.locator('.source-row')).to_have_count(24)
    page.get_by_role('button', name='下一页').click()
    expect(page.get_by_text('第 25–48 条，共 426 条')).to_be_visible()
    page.get_by_label('资料集合', exact=True).select_option(label='GraphRAG（22）')
    expect(page.locator('.source-row')).to_have_count(22)
    page.locator('#sidebar a[href="#home"]').last.click()

    page.get_by_role('button', name='GraphRAG 的全局搜索用什么证据？').click()
    page.get_by_role('button', name='开始查询').click()
    expect(page.get_by_role('heading', name='检索到的证据')).to_be_visible()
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
    assert not errors, errors


def test_query_progress(base, browser, output):
    page = browser.new_page(viewport={'width': 1440, 'height': 1080})
    page.goto(base)
    page.get_by_label('输入问题').fill('GraphRAG Global Search reports')
    page.get_by_role('button', name='开始查询').click()
    expect(page).to_have_url(base + '/#ask')
    expect(page.get_by_role('heading', name='正在等待模型回答')).to_be_visible()
    expect(page.locator('#query-elapsed')).to_have_text('已用 1 秒')
    if output:
        page.screenshot(path=output / 'query-progress.png', full_page=False)
    expect(page.get_by_role('heading', name='模型回答')).to_be_visible()
    page.get_by_label('输入问题').fill('GraphRAG Global Search retry')
    page.get_by_role('button', name='开始查询').click()
    expect(page.get_by_role('heading', name='正在等待模型回答')).to_be_visible()
    expect(page.get_by_role('heading', name='这次查询未完成')).to_be_visible()
    expect(page.locator('.query-progress-detail')).to_contain_text('等待模型回答')
    page.get_by_role('button', name='重新查询').click()
    expect(page.get_by_role('heading', name='模型回答')).to_be_visible()
    page.close()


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
            server = subprocess.Popen(['node', '--input-type=module', '-e', SERVER, mode], cwd=ROOT, stdout=subprocess.PIPE, text=True)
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
