'use client'

import { useState, useEffect } from 'react'

interface SettingsSection {
  title: string
  fields: { label: string; type: string; value: string; placeholder: string; key: string }[]
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<Record<string, string>>({
    projectName: 'Commander',
    defaultProvider: 'anthropic',
    defaultModel: 'claude-opus-4',
    apiKeyAnthropic: '',
    apiKeyOpenai: '',
    apiKeyGoogle: '',
    apiKeyCustom: '',
    ollamaBaseUrl: 'http://localhost:11434',
    maxTokens: '8192',
    temperature: '0.3',
    wikiAutoIngest: 'true',
    wikiLintInterval: '6',
    graphAutoRebuild: 'true',
    graphClusterAlgo: 'leiden',
    hooksEnabled: 'true',
    notifySlack: '',
    notifyEmail: '',
    theme: 'dark',
    dataPath: './data',
  })

  const [saved, setSaved] = useState(false)
  const [saving, setSaving] = useState(false)

  // Load persisted settings from DB on mount
  useEffect(() => {
    fetch('/api/settings')
      .then(r => r.json())
      .then((data: Record<string, string>) => {
        setSettings(prev => ({ ...prev, ...data }))
      })
      .catch(() => {/* use defaults */})
  }, [])

  const updateSetting = (key: string, value: string) => {
    setSettings(prev => ({ ...prev, [key]: value }))
    setSaved(false)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(settings),
      })
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } finally {
      setSaving(false)
    }
  }

  const sections: SettingsSection[] = [
    {
      title: 'General',
      fields: [
        { label: 'Instance Name', type: 'text', value: settings.projectName, placeholder: 'Commander', key: 'projectName' },
        { label: 'Data Path', type: 'text', value: settings.dataPath, placeholder: './data', key: 'dataPath' },
        { label: 'Theme', type: 'select', value: settings.theme, placeholder: '', key: 'theme' },
      ],
    },
    {
      title: 'AI Provider',
      fields: [
        { label: 'Default Provider', type: 'select', value: settings.defaultProvider, placeholder: '', key: 'defaultProvider' },
        { label: 'Default Model', type: 'text', value: settings.defaultModel, placeholder: 'claude-opus-4', key: 'defaultModel' },
        { label: 'Max Tokens', type: 'number', value: settings.maxTokens, placeholder: '8192', key: 'maxTokens' },
        { label: 'Temperature', type: 'text', value: settings.temperature, placeholder: '0.3', key: 'temperature' },
      ],
    },
    {
      title: 'API Keys',
      fields: [
        { label: 'Anthropic API Key', type: 'password', value: settings.apiKeyAnthropic, placeholder: 'sk-ant-...', key: 'apiKeyAnthropic' },
        { label: 'OpenAI API Key', type: 'password', value: settings.apiKeyOpenai, placeholder: 'sk-...', key: 'apiKeyOpenai' },
        { label: 'Google (Gemini) API Key', type: 'password', value: settings.apiKeyGoogle, placeholder: 'AIza...', key: 'apiKeyGoogle' },
        { label: 'Custom / OpenRouter Key', type: 'password', value: settings.apiKeyCustom, placeholder: 'sk-or-...', key: 'apiKeyCustom' },
        { label: 'Ollama Base URL', type: 'text', value: settings.ollamaBaseUrl, placeholder: 'http://localhost:11434', key: 'ollamaBaseUrl' },
      ],
    },
    {
      title: 'Knowledge Wiki',
      fields: [
        { label: 'Auto-Ingest Sources', type: 'toggle', value: settings.wikiAutoIngest, placeholder: '', key: 'wikiAutoIngest' },
        { label: 'Lint Interval (hours)', type: 'number', value: settings.wikiLintInterval, placeholder: '6', key: 'wikiLintInterval' },
      ],
    },
    {
      title: 'Knowledge Graph',
      fields: [
        { label: 'Auto-Rebuild on Commit', type: 'toggle', value: settings.graphAutoRebuild, placeholder: '', key: 'graphAutoRebuild' },
        { label: 'Clustering Algorithm', type: 'select', value: settings.graphClusterAlgo, placeholder: '', key: 'graphClusterAlgo' },
      ],
    },
    {
      title: 'Notifications',
      fields: [
        { label: 'Slack Webhook URL', type: 'text', value: settings.notifySlack, placeholder: 'https://hooks.slack.com/...', key: 'notifySlack' },
        { label: 'Email', type: 'email', value: settings.notifyEmail, placeholder: 'you@example.com', key: 'notifyEmail' },
      ],
    },
  ]

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-white">Settings</h1>
          <p className="text-sm text-slate-500 mt-1">Configure your Commander instance</p>
        </div>
        <button
          onClick={handleSave}
          className={`px-4 py-2 text-sm font-medium rounded-lg transition-all ${
            saved ? 'bg-success text-white' : 'bg-accent hover:bg-accent-hover text-white'
          }`}
        >
          {saving ? 'Saving...' : saved ? '✓ Saved' : 'Save Settings'}
        </button>
      </div>

      {sections.map((section) => (
        <div key={section.title} className="bg-surface-1 border border-surface-3 rounded-xl overflow-hidden">
          <div className="px-5 py-3 border-b border-surface-3">
            <h3 className="text-sm font-semibold text-white">{section.title}</h3>
          </div>
          <div className="p-5 space-y-4">
            {section.fields.map((field) => (
              <div key={field.key} className="flex items-center justify-between gap-4">
                <label className="text-sm text-slate-400 whitespace-nowrap">{field.label}</label>
                {field.type === 'toggle' ? (
                  <button
                    onClick={() => updateSetting(field.key, field.value === 'true' ? 'false' : 'true')}
                    className={`w-10 h-5 rounded-full transition-colors relative ${
                      field.value === 'true' ? 'bg-success' : 'bg-surface-4'
                    }`}
                  >
                    <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                      field.value === 'true' ? 'left-5' : 'left-0.5'
                    }`} />
                  </button>
                ) : field.type === 'select' ? (
                  <select
                    value={field.value}
                    onChange={(e) => updateSetting(field.key, e.target.value)}
                    className="bg-surface-2 border border-surface-4 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-accent/50 w-48"
                  >
                    {field.key === 'defaultProvider' && (
                      <>
                        <option value="anthropic">Anthropic</option>
                        <option value="openai">OpenAI</option>
                        <option value="google">Google</option>
                        <option value="local">Local</option>
                      </>
                    )}
                    {field.key === 'theme' && (
                      <>
                        <option value="dark">Dark</option>
                        <option value="light">Light</option>
                        <option value="system">System</option>
                      </>
                    )}
                    {field.key === 'graphClusterAlgo' && (
                      <>
                        <option value="leiden">Leiden</option>
                        <option value="louvain">Louvain</option>
                        <option value="spectral">Spectral</option>
                      </>
                    )}
                  </select>
                ) : (
                  <input
                    type={field.type}
                    value={field.value}
                    onChange={(e) => updateSetting(field.key, e.target.value)}
                    placeholder={field.placeholder}
                    className="bg-surface-2 border border-surface-4 rounded-lg px-3 py-1.5 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-accent/50 w-64"
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      ))}

      {/* Danger Zone */}
      <div className="bg-surface-1 border border-danger/30 rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-danger/20">
          <h3 className="text-sm font-semibold text-danger">Danger Zone</h3>
        </div>
        <div className="p-5 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm text-white">Reset All Data</div>
              <div className="text-xs text-slate-500">Remove all projects, agents, skills, hooks, and knowledge entries</div>
            </div>
            <button className="px-3 py-1.5 bg-danger/10 text-danger text-xs rounded-lg border border-danger/30 hover:bg-danger/20 transition-colors">
              Reset
            </button>
          </div>
          <div className="flex items-center justify-between">
            <div>
              <div className="text-sm text-white">Export Data</div>
              <div className="text-xs text-slate-500">Download all Commander data as JSON</div>
            </div>
            <button className="px-3 py-1.5 bg-surface-3 text-slate-400 text-xs rounded-lg hover:text-white transition-colors">
              Export
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
