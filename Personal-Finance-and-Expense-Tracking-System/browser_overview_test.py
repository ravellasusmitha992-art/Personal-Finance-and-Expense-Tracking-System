from datetime import date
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
    page.fill('#register-name', 'Overview User')
    page.fill('#register-email', 'overview@example.com')
    page.fill('#register-password', 'overview-pass')
    page.fill('#register-confirm', 'overview-pass')
    page.click('#register-form button[type=submit]')
    page.wait_for_selector('#login-panel:not([hidden])')
    page.fill('#login-email', 'overview@example.com')
    page.fill('#login-password', 'overview-pass')
    page.click('#login-form button[type=submit]')
    page.wait_for_selector('#app-shell:not([hidden])')
    page.click('#demo')
    page.select_option('#transaction-category','Food')
    assert 'Groceries' in page.inner_text('#list')
    assert 'Rent' not in page.inner_text('#list')
    assert '3,650' in page.inner_text('#filtered-expenses')
    with page.expect_download() as event:
        page.click('#csv')
    export = Path(event.value.path()).read_text(encoding='utf-8-sig')
    assert 'Groceries' in export and 'Rent' not in export
    page.fill('#transaction-min','4000')
    assert 'No matching transactions' in page.inner_text('#list')
    page.fill('#transaction-min','3000')
    page.fill('#transaction-max','4000')
    assert 'Groceries' in page.inner_text('#list')
    page.fill('#transaction-max','2000')
    assert 'Minimum amount' in page.inner_text('#amount-filter-error')
    page.click('#clear-filters')
    page.select_option('#transaction-category','Food')
    page.get_by_role('button',name='Copy transaction Groceries').click()
    assert page.locator('#heading').inner_text() == 'Duplicate transaction'
    assert page.locator('#note').input_value() == 'Groceries'
    assert page.locator('#remove').is_hidden()
    page.click('#editor button[aria-label=Close]')
    month = page.locator('#month').input_value()
    page.click('#previous-month')
    assert page.locator('#month').input_value() != month
    page.click('#current-month')
    assert page.locator('#month').input_value() == date.today().isoformat()[:7]
    page.click('#demo')
    assert 'Groceries' not in page.inner_text('#list')
    month=page.locator('#month').input_value()
    csv_text='Date,Description,Category,Type,Amount (INR)\n'+month+'-01,Imported lunch,Food,Expense,125.50\n'
    page.click('#import-preview')
    page.locator('#csv-import-file').set_input_files({'name':'transactions.csv','mimeType':'text/csv','buffer':csv_text.encode()})
    page.wait_for_function("!document.getElementById('csv-import-confirm').disabled")
    page.once('dialog',lambda dialog:dialog.accept())
    page.click('#csv-import-confirm')
    assert 'Imported lunch' in page.inner_text('#list')
    page.click('#import-preview')
    page.locator('#csv-import-file').set_input_files({'name':'transactions.csv','mimeType':'text/csv','buffer':csv_text.encode()})
    page.wait_for_function("document.getElementById('csv-import-status').textContent.includes('1 skipped')")
    assert page.locator('#csv-import-confirm').is_disabled()
    page.click('#csv-import-dialog button[aria-label=Close]')
    import json
    with page.expect_download() as event:
        page.click('#export-finance-json')
    backup=json.loads(Path(event.value.path()).read_text(encoding='utf-8'))
    assert backup['format']=='personal-finance-transactions-budgets'
    assert any(row['note']=='Imported lunch' for row in backup['rows'])
    assert 'password' not in backup and 'accounts' not in backup
    page.click('#previous-month')
    page.click('#limit')
    page.fill('#cap','8000')
    page.click('#plan button.primary')
    page.click('#next-month')
    page.click('#limit')
    assert page.locator('#copy-previous-budget').is_visible()
    page.click('#copy-previous-budget')
    assert float(page.locator('#cap').input_value())==8000
    page.click('#plan button.primary')
    assert '8,000' in page.inner_text('#usage')
    assert not errors, errors
    browser.close()
print('overview passed')
