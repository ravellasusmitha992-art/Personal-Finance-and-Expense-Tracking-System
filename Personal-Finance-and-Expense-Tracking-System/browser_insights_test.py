from pathlib import Path
from playwright.sync_api import sync_playwright
import os

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.environ.get('CHROME_EXECUTABLE'), args=['--no-sandbox'])
    page = browser.new_page(accept_downloads=True)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(Path('index.html').resolve().as_uri()+'#login')
    page.click('a[href="#register"]')
    page.fill('#register-name', 'Insights User')
    page.fill('#register-email', 'insights@example.com')
    page.fill('#register-password', 'insight-pass')
    page.fill('#register-confirm', 'insight-pass')
    page.click('#register-form button[type=submit]')
    page.wait_for_selector('#login-panel:not([hidden])')
    page.fill('#login-email', 'insights@example.com')
    page.fill('#login-password', 'insight-pass')
    page.click('#login-form button[type=submit]')
    page.wait_for_selector('#app-shell:not([hidden])')
    page.click('#demo')
    page.click('a[href="#insights"]')
    page.wait_for_selector('#insight-count')
    assert page.inner_text('#insight-count') == '5'
    assert '55,000' in page.inner_text('#insight-income')
    assert page.locator('#insight-daily-expenses tbody tr').count() == 4
    assert '12,500' in page.inner_text('#insight-daily-expenses')
    assert page.locator('#insight-weekdays tbody tr').count() == 7
    assert 'Monday' in page.inner_text('#insight-weekdays')
    assert 'No matching transactions' in page.inner_text('#insight-repeated')
    assert page.locator('#insight-bands tbody tr').count() == 5
    assert '12,500' in page.inner_text('#insight-bands')
    assert page.locator('#insight-concentration tbody tr').count() == 4
    assert 'Housing' in page.locator('#insight-concentration tbody tr').first.inner_text()
    assert 'Scheduled occurrences' in page.inner_text('#insight-origins')
    assert 'Other transactions' in page.inner_text('#insight-origins')
    assert 'Salary' in page.inner_text('#insight-income-sources')
    assert '100.0%' in page.inner_text('#insight-income-sources')
    assert page.locator('#insight-cash-flow tbody tr').count() == 5
    assert '35,800' in page.locator('#insight-cash-flow tbody tr').last.inner_text()
    with page.expect_download() as event:
        page.click('#insights-export')
    csv = Path(event.value.path()).read_text(encoding='utf-8-sig')
    assert 'Spending Insights' in csv and 'Monthly cash flow timeline' in csv
    assert 'Category concentration' in csv
    assert 'No category budgets to compare' in page.inner_text('#insight-category-budget')
    assert page.locator('#insight-period-comparison tbody tr').count() == 4
    assert '55,000' in page.inner_text('#insight-period-comparison')
    # Panel checks
    page.click('#demo')
    assert page.inner_text('#insight-count') == '0'
    assert not errors, errors
    browser.close()
print('insights passed')
