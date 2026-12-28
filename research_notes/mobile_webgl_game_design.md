# Mobile WebGL 短时游戏设计调研

## 核心一手来源

- Apple Developer, Onboarding for Games
  - 强调快速进入游戏，减少启动时的菜单、协议和免责声明延迟。
  - 教程应逐步引入复杂元素，允许玩家在学会后马上进行无引导操作。
  - 通过 App Store Connect 关注 session、active devices、retention 等指标。
  - 来源：https://developer.apple.com/app-store/onboarding-for-games/

- Unity, 2024 Gaming Report
  - 报告指出移动游戏中加入多人特征的产品平均 MAU 高于纯单人产品。
  - 报告同时讨论了 UGC 和持续内容更新对参与度的影响。
  - 来源：https://unity.com/resources/gaming-report-2024

- Unity, 2024 Mobile Growth and Monetization Report
  - 短挑战与更频繁的奖励适合偏好快速反馈的休闲用户。
  - 可玩广告的交互形式有利于让用户先理解游戏机制。
  - 来源：https://unity.com/resources/mobile-growth-monetization-report-2024

- MDN, WebGL best practices
  - 移动 WebGL 设计需要保守控制显存、纹理与渲染分辨率，并准备质量档位。
  - 批量绘制、减少同步调用、处理 context lost 有助于跨设备稳定性。
  - 来源：https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API/WebGL_best_practices

## 设计结论

1. 让玩家第一次点击后尽快进入可玩状态，核心规则最好在一次操作中理解。
2. 失败应该立刻给出原因和下一次可尝试的改进点，重试路径应短。
3. 记录突破的反馈要同时包含即时分数、个人最佳、阶段性里程碑与可比较的结果。
4. 差异化优先放在核心决策结构、信息呈现方式或世界规则，而不是增加菜单与内容量。
5. WebGL 作品优先选择低纹理依赖、可用几何和程序化效果表达的视觉方向。
6. 可以做异步社交、幽灵回放、每日种子等轻量社交结构，避免把短局体验变成等待匹配。
