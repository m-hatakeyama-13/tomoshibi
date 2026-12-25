# トモシビ：調査と設計の根拠

2026-12-25 に行った調査のまとめです。どのパズルゲームを作るかを決めるために、市場・心理学の論文・自動生成の研究の3方向を調べました。

確かめ方の注意：論文は題名・著者・年と要旨までを確かめたものが中心で、本文を全部読めたものは多くありません。確かめられなかったものは「未確認」と書いています。

## 1. 結論：何を作ったか

**数字の灯から上下左右に光をのばし、盤面をすべて照らす論理パズル。**

- 規則は1行で言える（数字の合計ぶんだけ光をのばす。全マスを照らせばクリア）。
- 盤面は毎回その場で自動生成。答えは必ず1つで、当てずっぽうなしで解ける。
- 時間制限・失敗・ライフなし。中断したら続きから。
- 旅（無限に続く）／今日の一問（全員同じ）／自由（大きさ・難しさ・かたちを選ぶ）の3モード。

## 2. 市場から分かったこと

| 型 | 代表作 | 面白さの核 | 自動生成との相性 |
|---|---|---|---|
| 論理推理型 | 数独、ノノグラム、ニコリ系、Simon Tatham 集 | 推測なしで一手ずつ確定できる納得感 | とても良い（解答器で解けること・難しさを保証できる） |
| 空間計画・経路型 | 倉庫番、Flow Free | 盤面全体を見通す計画、なぞって埋める気持ちよさ | 倉庫番型は悪い（大半が解けない盤面になる） |
| 整理・消去型 | Water Sort、Hexa Sort | 散らかったものが片づく快感 | 未確認 |
| 配置＋運＋連鎖型 | テトリス、2048、Block Blast、スイカゲーム | 規則が極小、毎回ちがう展開 | 良い（ステージ設計が要らない）が、運の比重が高い |
| マッチ3＋メタ進行 | Candy Crush、Royal Match | 短いステージと進行 | 運営と広告費が前提 |
| 日替わり共有型 | Wordle | 全員が同じ1問、結果だけ共有できる | 無限には遊べない |

長く遊ばれる作品に共通していたこと：

- **規則が小さい。** Threes は約14か月の開発で多くの案を捨て、単純さに戻った。Block Blast・スイカゲームの開発元も単純さを理由に挙げている。
- **時間の圧力がなく、失敗が軽い。** 2025年の世界ダウンロード首位の Block Blast は時間制限なし。
- **公平である。** Simon Tatham は「見えている情報だけで、推測せずに解けること」を生成器の絶対条件にしている。
- **共有できる。** Wordle は全員同じ問題だから流行った、と作者が述べている。

→ 「推測なしの論理推理」を核に、Flow Free 型の「なぞって盤面が埋まる」操作を組み合わせ、無限モードと日替わりを両立させることにした。

## 3. 論文から分かったことと、ゲームへの反映

| 分かったこと | 出典 | このゲームでの反映 |
|---|---|---|
| ゲームの魅力は、有能感・自律性・関係性が満たされることで説明できる | Ryan, Rigby & Przybylski (2006) | 一手ごとに灯がともる確かな手ごたえ／解く順番は自由／難しさ・ペース・かたちを選べる／今日の一問を共有 |
| 楽しさには、明確な目標と即時の反応が要る | Sweetser & Wyeth (2005) GameFlow | 「のこりマス数」と進み具合の棒を常に表示。なぞった瞬間に光と音が返る |
| 易しいほうが長く遊ばれた。逆U字仮説の一般性には疑問 | Lomas ら (2013) | 旅は易しめに始め、ゆっくり大きくする。迷ったら易しい側に倒す |
| 難しさそのものより、選べること・目新しさ・僅差が動機を高める（どれも中くらいが最大） | Lomas ら (2017) | 旅のペースを3段階から選べる。岩・矢じるしの灯・かたちのある盤面を少しずつ出す |
| ひらめいて解いた答えはよく覚えている。ひらめきの直後に報酬に関わる脳活動が出る | Danek ら (2013)、Oh ら (2020) | 総当たりではなく「この灯しか届かない」と気づくと進む構造。ヒントは2段階（まず注目する灯だけ示し、ひらめきを残す） |
| 暗号クロスワード愛好家が続ける最大の理由は「Aha!」の瞬間 | Friedlander & Fine (2018) | 同上 |
| 演出は見た目の魅力を上げるが、成績を下げた例があり、過剰は逆効果になり得る | Hicks ら (2019)、Juul & Begy (2016)、Kao ら (2024) | 演出は成功に連動させて短く。盤面の読み取りを邪魔しない |
| 未完了課題を「よく覚えている」効果は支持されないが、「再開したくなる」傾向は一般的 | Ghibellini & Meier (2025) | 途中の盤面を自動保存し、ホームに「つづきから」を出す |
| 好奇心は「知っていることと知りたいことの隙間」から生じる | Loewenstein (1994) | クリア画面で、次のレベルの大きさ・難しさ・かたちを少しだけ見せる |
| 運による惜しい負けは、続けたい気持ちと同時に苛立ちを強める | Larche ら (2017) | 運の要素を入れない。行きづまりは必ず理屈で解ける |
| カジュアルゲームは気分の改善・ストレス低下と結びついた | Russoniello ら (2009)（開発会社の資金提供あり） | 時間制限なし、静かな音、1問が短い |

確かめられなかったもの：Csikszentmihalyi の原典、Hunicke (2005) の評価結果、数独を続ける動機の実証研究、need for closure とパズルの関係。

## 4. 自動生成の研究から分かったことと、生成器の設計

- **型の選択**：Simon Tatham の開発者文書にある「答えを先に構成する」「解答器が詰まった所だけ直す」「多めに作って選ぶ」を組み合わせた。
- **公平さ**：どの時点でも、今ある情報から正しい一手を導けること。元にもどす機能があっても、当て推量が要る問題は不公平とされる（Tatham）。
- **難しさの測り方**：状態空間の大きさや最短手数は当てにならない。必要な手筋の段階、手どうしの依存、直感に反する手の数が効く（Pelánek 2011・2014、Jarušek & Pelánek 2010、van Kreveld ら 2015）。
- **自動生成の弱点**：ニコリは「作者と解き手の対話がない」「易しい入口がなく、いきなり込み入った連鎖を求める例がある」と指摘している。

このゲームの生成器：

1. 答え（どの灯がどのマスを照らすか）を先に組み立てる。
2. 解答器で解の数を数える。2つ以上あれば、ちがいの出る場所に灯を足して1つにしぼる。
3. まっすぐ並んだ灯をまとめて数を減らし、手ごたえを上げる（答えが1つのままであることを毎回確かめる）。
4. 人と同じ理屈だけを使う解答器で難しさを判定する。
   - やさしい〜むずかしい：決まる所を順に決めるだけで解ける。
   - たつじん：「もしここまでのばしたら行きづまる」を1段だけ読む必要がある。ただし最初の数手は素直に進める問題だけを出す（入口の保証）。
   - それ以上の当て推量が要る問題は出さない。
5. 候補を複数作り、狙った難しさに合うものを選ぶ。作業は画面の裏で先回りして行う。

測定結果（Node）：

- 大きさ別の測定（各12問）：4×4〜10×10 のすべてで、答えが1つ・解答が正しいことを全数確認。生成時間は「むずかしい」まで平均 40ms 以下、「たつじん」10×10 で最大 0.45 秒。
- 大量テスト（`node tools/bulk-test.js`）：旅の最初の120レベル×3ペース、自由モードの大きさ・難しさ・かたち・しかけの全組み合わせ、日替わり60日ぶんの計 1,300 盤面で不合格 0。確かめた内容は「答えが正しい」「答えが1つ」「ヒントの順にたどると必ず解ける」「岩・かたち・矢じるしが守られる」「日替わりが毎回同じ盤面になる」。最長の生成時間は約 1 秒。
- 「たつじん」を狙って作れず「むずかしい」になったものが 1,300 中 10 あった（そのときは画面の表示も「むずかしい」にしている）。

## 5. 主な出典

- Ryan, Rigby & Przybylski (2006) The Motivational Pull of Video Games. https://doi.org/10.1007/s11031-006-9051-8
- Sweetser & Wyeth (2005) GameFlow. https://doi.org/10.1145/1077246.1077253
- Lomas, Patel, Forlizzi & Koedinger (2013) Optimizing challenge in an educational game using large-scale design experiments. https://doi.org/10.1145/2470654.2470668
- Lomas ら (2017) Is Difficulty Overrated? https://hcii.cmu.edu/news/chi-preview-researchers-hcii-believe-difficulty-can-be-overrated-games
- Danek ら (2013) Aha! experiences leave a mark. https://link.springer.com/doi/10.1007/s00426-012-0454-8
- Oh ら (2020) An insight-related neural reward signal. https://www.pubmed.gov/32194279/
- Friedlander & Fine (2018) https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2018.00904/full
- Hicks ら (2019) Juicy Game Design. https://doi.org/10.1145/3311350.3347171
- Ghibellini & Meier (2025) https://doi.org/10.1057/s41599-025-05000-w
- Abuhamdeh, Csikszentmihalyi & Jalal (2015) https://doi.org/10.1007/s11031-014-9425-2
- Larche, Musielak & Dixon (2017) https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5445157/
- Tatham, Developer documentation "Writing a new puzzle". https://www.chiark.greenend.org.uk/~sgtatham/puzzles/devel/writing.html
- De Kegel & Haahr (2020) Procedural Puzzle Generation: A Survey. https://doi.org/10.1109/TG.2019.2917792
- Pelánek (2014) Difficulty Rating of Sudoku Puzzles: An Overview and Evaluation. https://arxiv.org/abs/1403.7373
- Jarušek & Pelánek (2010) Difficulty Rating of Sokoban Puzzle. https://www.fi.muni.cz/~xpelanek/publications/stairs2010-final.pdf
- van Kreveld, Löffler & Mutser (2015) Automated Puzzle Difficulty Estimation. https://doi.org/10.1109/CIG.2015.7317913
- ニコリ "A well-made Sudoku is a pleasure to solve". https://www.nikoli.co.jp/en/?p=24258
- 2025年のダウンロード順位（AppMagic 由来の推定値）. https://www.pocketgamer.biz/the-most-downloaded-mobile-games-of-2025
