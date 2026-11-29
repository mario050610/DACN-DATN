"""Read-only report evidence. Never outputs shipping contacts, emails or sessions."""
import argparse
import json
import os
import sqlite3
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def read_db(path):
    path = Path(path).resolve()
    if not path.is_file():
        raise ValueError('Database chưa tồn tại. Kiểm tra nơi backend đang lưu dữ liệu.')
    return sqlite3.connect(path.as_uri() + '?mode=ro', uri=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    choice = parser.add_mutually_exclusive_group(required=True)
    choice.add_argument('--order', help='Mã PR-… thật vừa được ghi nhận')
    choice.add_argument('--job', help='ID training job đã hoàn tất')
    parser.add_argument('--database', default=os.getenv('AUTH_DATABASE_PATH', str(ROOT / 'backend/data/accounts.sqlite3')))
    parser.add_argument('--jobs-database', default=str(Path(os.getenv('TRAINING_JOBS_DIR', str(ROOT / 'tmp/ai-training'))) / 'jobs.sqlite3'))
    args = parser.parse_args()
    try:
        if args.order:
            with read_db(args.database) as db:
                row = db.execute('SELECT revision,data FROM lifecycle_state WHERE id=1').fetchone()
                state = json.loads(row[1]) if row else {}
                order = next((o for o in state.get('orders', []) if o['id'] == args.order), None)
                if order is None:
                    raise ValueError('Không tìm thấy mã đơn trong database này.')
                product = next((p for p in state.get('products', []) if p['id'] == order['productId']), {})
                result = {'storage': 'lifecycle_state', 'revision': row[0], 'productName': product.get('name'),
                          'order': {k: order.get(k) for k in ('id', 'campaignId', 'productId', 'quantity', 'unitPrice', 'total', 'createdAt', 'orderStatus', 'paymentStatus')}}
        else:
            with read_db(args.jobs_database) as db:
                row = db.execute('SELECT status,created,updated,request,result FROM jobs WHERE id=?', (args.job,)).fetchone()
                if row is None:
                    raise ValueError('Không tìm thấy training job trong database này.')
                request, saved = json.loads(row[3]), json.loads(row[4]) if row[4] else {}
                result = {'jobId': args.job, 'status': row[0], 'created': row[1], 'updated': row[2],
                          'request': {k: request.get(k) for k in ('campaignId', 'productName', 'mode', 'modelAlgorithm', 'currentDate')},
                          'result': {k: saved[k] for k in ('modelVersion', 'modelLabel', 'dataset', 'provenance', 'metrics', 'baseline', 'predictedFinalDemand', 'demandLower', 'demandUpper', 'successProbability', 'productionRange') if k in saved}}
        print(json.dumps(result, ensure_ascii=False, indent=2))
    except (ValueError, sqlite3.Error, json.JSONDecodeError) as error:
        parser.exit(1, str(error) + '\n')


if __name__ == '__main__':
    main()
