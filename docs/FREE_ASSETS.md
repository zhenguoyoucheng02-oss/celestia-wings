# Free / CC0 Asset Upgrade Candidates (`CELESTIA WINGS`)

現在のゲームは外部CDN依存ゼロ（完全オフライン試遊HTML対応・初期読み込み最速化）のため、すべて**プロシージャル生成＋Web Audio合成**で動作しています。
さらにゼルダ級のフォトリアル／スタイライズド品質へ一段階引き上げる際、ライセンス上の懸念なく**無料・商用可（CC0等）**で差し替え可能な厳選アセット候補をカテゴリ別にまとめます。

> [!TIP]
> 導入時は、`public/assets/` へローカル配置してバンドルサイズを管理し、iPad/スマホ向けの軽量LOD（Textures 1K/2K圧縮、Basis/KTX2、glTF Draco圧縮）を併用するとfpsを維持したまま見た目を大幅に向上できます。

## 1. HDRI スカイ・環境光（Technique #1 HDRI / #6 Reflections）
| アセット名 | 配布元 | ライセンス | 用途 |
| :--- | :--- | :--- | :--- |
| `kloofendal_48d_partly_cloudy_puresky` | [Poly Haven](https://polyhaven.com/hdris) | CC0 | 昼の蒼穹・大聖堂大理石のリフレクション用 |
| `sunflowers_puresky` | [Poly Haven](https://polyhaven.com/hdris) | CC0 | 黄金の朝焼け（Dawn）の柔らかな逆光・雲海照り返し |
| `kiara_1_dawn` | [Poly Haven](https://polyhaven.com/hdris) | CC0 | 暁〜薄明のグラデーションと神聖な光色 |
| `kloppenheim_06_puresky` | [Poly Haven](https://polyhaven.com/hdris) | CC0 | 星月夜（Starlight）の静謐な天界ブルー |

## 2. PBR マテリアル（Albedo / Normal / Roughness / AO — Techniques #5 & #7）
| アセット名 | 配布元 | ライセンス | 用途 |
| :--- | :--- | :--- | :--- |
| `Marble012` / `Marble019` | [ambientCG](https://ambientcg.com/) | CC0 | 白亜の大聖堂・柱・祭壇の繊細な静脈模様と法線 |
| `Travertine003` | [ambientCG](https://ambientcg.com/) | CC0 | 古代の石橋・テラス縁石・遺跡アーチ |
| `Rock035` / `CliffJagged004` | [ambientCG](https://ambientcg.com/) | CC0 | 浮遊島の断崖絶壁・苔むした岩塊 |
| `Grass004` / `Ground037` | [ambientCG](https://ambientcg.com/) | CC0 | 草原プラトーの有機的な地表・土混じりの縁 |
| `Metal032` (Brushed Gold) | [ambientCG](https://ambientcg.com/) | CC0 | 光輪・肩当て・武器・装飾金のPBRマイクロ傷 |
| `Water001` (Normal Sequence) | [ambientCG](https://ambientcg.com/) | CC0 | 聖泉プールと滝面の繊細な波紋法線マップ |

## 3. 3D モデル・自然物・建築モジュール（Techniques #3 & #4）
| パック名 | 配布元 | ライセンス | 用途 |
| :--- | :--- | :--- | :--- |
| **Ultimate Stylized Nature Pack** | [Quaternius](https://quaternius.com/) | CC0 | ゼルダ調の枝分かれ大樹・低木・花畑・苔岩 |
| **Ultimate Modular Ruins Pack** | [Quaternius](https://quaternius.com/) | CC0 | 崩壊柱・アーチ・古代の空中遺跡パーツ |
| **KayKit Dungeon / Fantasy Props** | [KayKit](https://kaylousberg.itch.io/) | CC0 | 聖火台・石灯籠・祭壇・バナー・水晶台座 |
| **Nature Kit / Fantasy Town Kit** | [Kenney](https://kenney.nl/assets) | CC0 | 軽量LOD用の遠景樹木・橋・石垣バリエーション |

## 4. キャラクターリグ＆アニメーション（Skinned glTF 導入時）
| アセット名 | 配布元 | ライセンス | 用途 |
| :--- | :--- | :--- | :--- |
| **Universal Base Characters** | [Quaternius](https://quaternius.com/) | CC0 | スキニング済みベース素体（衣装・羽・顔をBlenderでカスタム） |
| **Humanoid Animation Library** | [Mixamo](https://www.mixamo.com/) | Royalty-Free (アカウント無料) | 歩行・疾走・登攀・滑空・斬撃・待機モーションのリターゲット候補 |

## 5. 空間オーディオ・フォーリー素材（Web Audio サンプル併用時）
| コレクション | 配布元 | ライセンス | 用途 |
| :--- | :--- | :--- | :--- |
| **GDC GameAudioGDC Bundles** | [Sonniss](https://sonniss.com/gameaudiogdc) | Royalty-Free (無料・商用可) | 高所風切り音・衣擦れ・翼の羽ばたき・重厚な石の残響 |
| **Footsteps (Stone / Grass / Water)** | [Freesound CC0](https://freesound.org/) | CC0 | 材質別足音の生録音バリエーション |
| **Mountain Stream / Waterfall Loop** | [Freesound CC0](https://freesound.org/) | CC0 | 蒼滝・聖泉の距離減衰アンビエントループ |
| **Campfire Crackle & Steam Hiss** | [Freesound CC0](https://freesound.org/) | CC0 | 聖火台・上昇気流・水消火の蒸気音 |

## 導入時の軽量化チェックリスト
1. テクスチャは **WebP/AVIF または KTX2 (Basis Universal)** へ圧縮し、モバイル向けは **1024px 上限**にする。
2. glTF メッシュは `gltf-transform` 等で **Draco/Meshopt 圧縮**し、ポリゴン予算を主人公 15k tris / 背景全体 150k tris 以内に収める。
3. 音声ループは **OGG/MP3 モノラル 64–96kbps** に抑え、距離減衰 (`PannerNode` / `GainNode`) で同時発音数を制限する。
