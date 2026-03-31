"""Neo Stock Team CLI 入口。"""

import argparse
import sys


def main() -> None:
    parser = argparse.ArgumentParser(prog="neo-stock-team", description="Neo Stock Team CLI")
    sub = parser.add_subparsers(dest="command")

    # import 子命令（M1.12 实现）
    import_parser = sub.add_parser("import", help="导入 YAML 配置到数据库")
    import_parser.add_argument("file", help="YAML 配置文件路径")

    # export 子命令（M1.12 实现）
    export_parser = sub.add_parser("export", help="从数据库导出 YAML 配置")
    export_parser.add_argument("--workflow", required=True, help="Workflow ID")
    export_parser.add_argument("--output", "-o", help="输出文件路径")

    args = parser.parse_args()

    if args.command is None:
        parser.print_help()
        sys.exit(0)

    if args.command == "import":
        _handle_import(args.file)
    elif args.command == "export":
        _handle_export(args.workflow, args.output)


def _handle_import(file_path: str) -> None:
    # M1.12 实现
    print(f"导入配置: {file_path} (尚未实现)")


def _handle_export(workflow_id: str, output: str | None) -> None:
    # M1.12 实现
    print(f"导出 Workflow: {workflow_id} (尚未实现)")


if __name__ == "__main__":
    main()
