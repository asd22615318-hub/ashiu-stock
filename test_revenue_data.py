"""Synthetic parser/retention test fixtures only, never published as market data."""
import unittest
from unittest.mock import patch
from revenue_data import month_offset, retain_history, parse_history, backfill_history

class RevenueDataTests(unittest.TestCase):
    def test_calendar_and_retention(self):
        self.assertEqual(month_offset('2026-01', -1), '2025-12')
        old = {'month':'2025-12','yoy':-2,'yoy_history':{'2021-01':7,'2025-11':-3},'amount_history':{'2025-11':100}}
        stock = {'month':'2026-01','yoy':10,'amount':110,'prior_month_amount':100,'prior_year_amount':100}
        retain_history(old, stock)
        self.assertEqual(stock['previous_yoy'], -2)
        self.assertEqual(stock['amount_history']['2025-12'],100)
        self.assertEqual(stock['amount_history']['2025-01'],100)
        self.assertNotIn('2021-01',stock['yoy_history'])
        self.assertNotIn('2025-02',stock['amount_history'])

    def test_missing_amount_is_not_inferred(self):
        stock={'month':'2026-01','yoy':15,'amount':None,'prior_month_amount':0,'prior_year_amount':None}
        retain_history({},stock)
        self.assertEqual(stock['amount_history'],{'2025-12':0})
        self.assertNotIn('previous_yoy',stock)

    def test_historical_report_parse_and_validation(self):
        rows=''.join('<tr>'+''.join('<td>'+v+'</td>' for v in [str(1000+i),'測試','1,250','1,000','1,000','25','25','1250','1000','25','-'])+'</tr>' for i in range(300))
        html=('<h1>上市公司114年12月份(累計與當月)營業收入統計表</h1><p>單位：千元</p><table>'+rows+'</table>').encode('cp950')
        parsed=parse_history(html,'上市','2025-12')
        self.assertEqual(parsed['1000'],(1250,1000,1000,25))
        with self.assertRaises(ValueError):parse_history(html,'上市','2025-11')
        with self.assertRaises(ValueError):parse_history(b'<html>error</html>','上市','2025-12')

    def test_backfill_priority_and_preserves_official_current(self):
        stock={'market':'上市','month':'2026-01','yoy':12,'amount_history':{'2025-12':200},'yoy_history':{}}
        with patch('revenue_data.urllib.request.urlopen') as request, patch('revenue_data.parse_history',return_value={'1234':(100,90,80,5)}):
            completed=backfill_history({'1234':stock},'2026-01',{})
        self.assertEqual(request.call_count,6)
        self.assertIn('上市:2025-02',completed)
        self.assertEqual(stock['amount_history']['2025-02'],100)
        self.assertEqual(stock['amount_history']['2025-12'],200)
        self.assertEqual(stock['previous_yoy'],5)

if __name__=='__main__':unittest.main()
