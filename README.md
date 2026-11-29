# 洗いざらい研究所 / Arai-Sarai Lab

公開データ（論文・特許・統計など）を組み合わせて、まだ誰も並べていない順位を出すサイト群。毎週自動で集め直し、自己点検し、新しい切り口を足していく。日本語・English・中文・한국어・Español。

**https://arai-sarai-data.github.io/lab/**

| サイト | データ |
|---|---|
| いま伸びている研究、消えていく研究 | OpenAlex |
| 研究のコスパ 世界ランキング | OpenAlex × World Bank |

- 仕組み：`factory/`（収集・生成・自己点検）、`.github/workflows/factory.yml`（毎週の自動実行と公開）、`data/`（集めたデータと点検結果。履歴は git に残る）
- 成長の手順：[GROWTH.md](GROWTH.md)、案の一覧：[ideas.json](ideas.json)
- 数字の誤りは Issue へ。

Data: OpenAlex (CC0), World Bank Open Data (CC BY 4.0). Code: MIT.
