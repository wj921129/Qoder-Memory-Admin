/**
 * Qoder Memory Topology Console - 基础业务常量与柔和星体色板字典 (Constants)
 */
window.QM = window.QM || {};

window.QM.constants = (function() {
  // 认知分类星体语义色映射 (16 个底层物理子目录)
  const CATEGORY_MAP = {
    common_pitfalls_experience: { name: "常见工程避坑", color: "#fb7185", border: "#e11d48", core: "#ffe4e6" },
    important_decision_experience: { name: "重大决策经验", color: "#f5c26b", border: "#d97706", core: "#fef3c7" },
    development_code_specification: { name: "开发与代码规约", color: "#38bdf8", border: "#0284c7", core: "#e0f2fe" },
    development_practice_specification: { name: "工程实践规约", color: "#60a5fa", border: "#2563eb", core: "#dbeafe" },
    development_comment_specification: { name: "代码与注释规约", color: "#5eead4", border: "#0d9488", core: "#ccfbf1" },
    project_architecture: { name: "系统与模块架构", color: "#818cf8", border: "#4f46e5", core: "#e0e7ff" },
    project_tech_stack: { name: "项目技术栈", color: "#a78bfa", border: "#7c3aed", core: "#ede9fe" },
    project_introduction: { name: "系统与业务概述", color: "#5eead4", border: "#14b8a6", core: "#ccfbf1" },
    project_build_configuration: { name: "编译构建配置", color: "#f5c26b", border: "#d97706", core: "#fef3c7" },
    project_dependency_configuration: { name: "依赖管理配置", color: "#fbbf24", border: "#ca8a04", core: "#fef08a" },
    learned_skill_experience: { name: "工作流与技能经验", color: "#a78bfa", border: "#7c3aed", core: "#ede9fe" },
    task_summary_experience: { name: "任务交付复盘", color: "#34d399", border: "#059669", core: "#d1fae5" },
    tool_experience: { name: "工具与环境经验", color: "#38bdf8", border: "#0891b2", core: "#cffafe" },
    user_behavior: { name: "用户习惯与偏好", color: "#f472b6", border: "#db2777", core: "#fce7f3" },
    user_communication: { name: "交互与沟通习惯", color: "#fb7185", border: "#be123c", core: "#ffe4e6" },
    common: { name: "通用工程规约", color: "#94a3b8", border: "#475569", core: "#e2e8f0" }
  };

  // Qoder 官方四大元数据类型 (user / feedback / project / reference)
  const TYPE_MAP = {
    project:   { name: "工程架构与规约 (project)", iconName: "layers" },
    feedback:  { name: "踩坑反馈与修正 (feedback)", iconName: "alert-triangle" },
    user:      { name: "用户习惯与偏好 (user)",     iconName: "user" },
    reference: { name: "外部规范与参考 (reference)", iconName: "book-open" }
  };

  // Qoder 官方四大分类体系 (国际版与国内版统一 SSOT)
  const OFFICIAL_CATEGORIES = {
    spec: {
      id: "spec",
      name: "开发规范",
      iconName: "link",
      color: "#60a5fa",
      subs: [
        "development_code_specification",
        "development_practice_specification",
        "development_comment_specification",
        "development_test_specification"
      ]
    },
    project: {
      id: "project",
      name: "项目信息",
      iconName: "book-open",
      color: "#818cf8",
      subs: [
        "project_architecture",
        "project_dependency_configuration",
        "project_environment_configuration",
        "project_build_configuration",
        "project_ide_configuration",
        "project_introduction",
        "project_rule",
        "project_scm_configuration",
        "project_tech_stack"
      ]
    },
    experience: {
      id: "experience",
      name: "经验教训",
      iconName: "lightbulb",
      color: "#fb7185",
      subs: [
        "common_pitfalls_experience",
        "important_decision_experience",
        "task_experience",
        "expert_experience",
        "learned_skill_experience",
        "mcp_experience",
        "skill_experience",
        "tool_experience",
        "plan_experience"
      ]
    },
    task: {
      id: "task",
      name: "任务总结",
      iconName: "check-circle",
      color: "#5eead4",
      subs: [
        "task_summary_experience",
        "task_breakdown_experience",
        "task_flow_experience",
        "history_task_reference_files",
        "history_task_workflow"
      ]
    }
  };

  function mapToOfficialGroup(subCatName) {
    if (!subCatName) return { id: "experience", name: "经验教训", iconName: "lightbulb", color: "#fb7185" };
    for (const grp of Object.values(OFFICIAL_CATEGORIES)) {
      if (grp.subs.includes(subCatName)) {
        return { id: grp.id, name: grp.name, iconName: grp.iconName, color: grp.color };
      }
    }
    if (subCatName.startsWith("project_")) return { id: "project", name: "项目信息", iconName: "book-open", color: "#818cf8" };
    if (subCatName.startsWith("development_")) return { id: "spec", name: "开发规范", iconName: "link", color: "#60a5fa" };
    if (subCatName.startsWith("task_") || subCatName.startsWith("history_")) return { id: "task", name: "任务总结", iconName: "check-circle", color: "#5eead4" };
    return { id: "experience", name: "经验教训", iconName: "lightbulb", color: "#fb7185" };
  }

  return {
    CATEGORY_MAP,
    TYPE_MAP,
    OFFICIAL_CATEGORIES,
    mapToOfficialGroup
  };
})();

// 向下兼容旧调用
window.QM_CONSTANTS = window.QM_CONSTANTS || window.QM.constants;
