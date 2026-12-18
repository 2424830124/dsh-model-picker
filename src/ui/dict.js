/**
 * The picker's two dictionaries.
 *
 * Kept as a plain object rather than the Client locale service because the
 * strings are this component's own copy, not a namespace other plugins
 * translate. Adding a language is one more entry here.
 *
 * Only keys the component actually reads belong here: an entry nobody looks up
 * is a string that silently rots, and a reviewer cannot tell it is dead. That
 * rule is also why the provider-specific copy (credit balances, load dots,
 * deployment tabs, verdict tokens) is NOT here any more: it moved into the
 * plugin that owns those cards, which renders them through the provider-card
 * slot.
 */
const DICT = {
  'zh-CN': {
    placeholder: '搜索模型',
    empty: '没有匹配的模型',
    loading: '正在读取模型列表…',
    retry: '重试',
    noCatalog: '当前没有可用模型',
    trigger: (name) => `${name}（点此切换模型）`,
    effortTitle: (name) => `思考档位：${name}（点此调整）`,
    effortHeading: '思考强度',
    effortHint: '更高的强度通常需要更多思考时间。',
    switchFailed: '切换失败',
    expand: '展开',
    collapse: '收起',
    noModels: '暂无可用模型',
    /**
     * The Team switch icon in the composer toolbar.
     *
     * The shipped Team plugin contributes its own row to the model menu, which
     * this picker cannot render (child declarations are exclusive per slot key),
     * so the switch is redrawn here. Its two states are read from the host
     * projection; the copy is this plugin's own.
     */
    teamHeading: '智能体团队协作',
    teamSwitchLabel: '启用智能体团队协作',
    teamOn: '已开启',
    teamFailed: '无法确认智能体团队协作设置已保存，请重试'
  },
  en: {
    placeholder: 'Search models',
    empty: 'No matching model',
    loading: 'Loading models…',
    retry: 'Retry',
    noCatalog: 'No model is currently available',
    trigger: (name) => `${name} (click to switch model)`,
    effortTitle: (name) => `Reasoning level: ${name} (click to change)`,
    effortHeading: 'Reasoning effort',
    effortHint: 'Higher effort usually takes more time to think.',
    switchFailed: 'Switch failed',
    expand: 'Expand',
    collapse: 'Collapse',
    noModels: 'No models yet',
    teamHeading: 'Agent teamwork',
    teamSwitchLabel: 'Enable agent teamwork',
    teamOn: 'On',
    teamFailed: 'Could not confirm the agent teamwork setting was saved. Try again'
  }
}

/**
 * Resolve a dictionary from a locale id.
 *
 * @param localeId - the active locale, e.g. `zh-CN` or `en-US`.
 * @returns the matching dictionary, English when the language is unknown.
 */
export function dictionaryFor(localeId) {
  return DICT[String(localeId ?? '').toLowerCase().startsWith('zh') ? 'zh-CN' : 'en']
}
