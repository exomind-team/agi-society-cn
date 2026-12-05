---
title: '“通用”的专用化：通用人工智能的工业应用探索'
relations:
  - person: zhang-tao
    role: author
    source: /wiki/papers/zhang-2025-agi-specialization#署名与来源
    status: confirmed
    confidence: publisher-record
  - person: sun-changxin
    role: author
    source: /wiki/papers/zhang-2025-agi-specialization#署名与来源
    status: confirmed
    confidence: publisher-record
  - person: wang-tao
    role: author
    source: /wiki/papers/zhang-2025-agi-specialization#署名与来源
    status: confirmed
    confidence: publisher-record
  - person: wang-pei
    role: author
    source: /wiki/papers/zhang-2025-agi-specialization#署名与来源
    status: confirmed
    confidence: publisher-record
  - person: liu-kai
    role: author
    source: /wiki/papers/zhang-2025-agi-specialization#署名与来源
    status: confirmed
    confidence: publisher-record
tags:
  - NARS
  - 工业应用
  - 机器教育
---

# “通用”的专用化：通用人工智能的工业应用探索

英文发表题名：*The Specialization of AGI: Exploration of Industrial Applications for General Artificial Intelligence*。

[[/wiki/people/zhang-tao|张涛（Tao Zhang）]]、[[/wiki/people/sun-changxin|孙常新（Changxin Sun）]]、[[/wiki/people/wang-tao|王涛（Tao Wang）]]、吴震宇（Zhenyu Wu）、莫克陶（Ketao Mo）、沈伟林（Weilin Shen）、[[/wiki/people/wang-pei|王培（Pei Wang）]]、[[/wiki/people/liu-kai|刘凯（Kai Liu）]]

收于 *Artificial Intelligence Logic and Applications*（AILA 2024 论文集），*Communications in Computer and Information Science*，2248，316–323 页。Springer，2025 年；首次在线发表于 2025 年 1 月 31 日。DOI：[10.1007/978-981-96-0354-1_27](https://doi.org/10.1007/978-981-96-0354-1_27)。

## 文章讨论了什么

怎样让一个面向多种任务的推理系统，更集中地完成一项工业检测任务？作者以 OpenNARS 为例，讨论在学习时间、任务效率和通用性之间如何取舍，提出结合「先验设计」与「教育引导」的专用化路径。

具体做法有四项：

- **规则精简**：根据目标任务筛选推理规则，减少无关推理。
- **任务聚焦**：调整任务预算参数，让资源调度更集中于当前检测任务。
- **结构化教学**：先提供方向、格点状态与缺陷连续性的经验，再逐步引入任务。
- **启发式教学**：把复杂问题拆成子任务，通过提问引导系统形成推理路径。

## 钢材表面缺陷检测案例

作者把裂缝检测转化为「锚点与路径游走」：从已发现的缺陷出发，判断相邻格点的状态，沿可能的方向继续寻找缺陷，最终形成裂缝路径。相关经验用 Narsese 表达。文中还示意了 OpenNARS 与 YOLO 配合、根据连续性经验补全漏检路径的思路。

英文正式发表稿（所提供 PDF 第 7 页）比较了专用版与 OpenNARS 1.5.8、3.0.4、3.1.2 的若干推理操作时间，作者报告专用化后的推理效率有所改善。论文的讨论部分也指出：是否使用专用化 OpenNARS，应按工业场景及系统各自的长处判断，而非预设它能在所有任务上替代专用 AI。

## 署名与来源

- [Springer 出版题录](https://link.springer.com/chapter/10.1007/978-981-96-0354-1_27)与[出版社登记的 Crossref 元数据](https://api.crossref.org/works/10.1007/978-981-96-0354-1_27)确认英文题名、八位作者顺序、出版年份、页码和 DOI；核对日期为 2026 年 12 月 5 日。AILA 2024 是会议届次，2025 年是出版年份。
- Springer 的作者单位及英文正式发表稿首页将第一作者 Tao Zhang 与 Changxin Sun 列在渤海大学教育科学学院，Tao Wang 列在湖北经济学院信息工程学院。这里记录的是论文署名单位，不作现职说明。
- 作者中文名由维护者确认，署名顺序以英文正式发表稿为准。吴震宇、莫克陶、沈伟林分别对应 Zhenyu Wu、Ketao Mo、Weilin Shen。
- 维护者确认：八页英文 PDF 为正式发表稿，六页中文 PDF 为内部版本，因此未列作者。中文题名沿用内部版本；本页内容摘要以英文正式发表稿为依据，中文内部版本不公开。

## 阅读时的边界

英文正式发表稿没有完整交代数据集规模、运行硬件、重复实验次数与误差统计。图示的推理时间比较也不等于完整的缺陷检测准确率评估。复现实验仍需相应代码、任务输入与测量条件；本页不据图估算加速百分比，也不把案例说明写成产线部署结论。

本页收录题录与编辑摘要，未转载中英文 PDF；全文入口为出版社页面。延伸阅读可从[[/wiki/papers/liu-2023-teaching-machines-effectiveness|《像教育人一样教育机器》]]与[[/projects/nars_impl/opennars|OpenNARS 项目介绍]]开始。
