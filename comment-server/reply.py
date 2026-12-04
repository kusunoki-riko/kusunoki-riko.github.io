# 作者自己补一条回复。访客的接口不能把作者标记写成真。

import argparse
import sys

import db
from server import clean_content, clean_nickname, valid_page


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--page", required=True)
    parser.add_argument("--content", required=True)
    parser.add_argument("--nickname", default="楠理子")
    args = parser.parse_args()
    nickname = clean_nickname(args.nickname)
    content = clean_content(args.content)
    if not valid_page(args.page) or nickname is None or content is None:
        print("页面、昵称或内容不对。", file=sys.stderr)
        return 1
    comment = db.insert(args.page, nickname, content, author_reply=True)
    print(comment["id"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
