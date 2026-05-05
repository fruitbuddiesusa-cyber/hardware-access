'use client'

import { useRef, useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Send, Brain, Camera, Plane, Printer, Radar, Loader2, Bot, User,
  Mic, Wrench, ChevronRight, Zap, Workflow,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import { useHardwareStore } from '@/store/hardware-store'

const quickActions = [
  { label: 'Take Photo', icon: Camera, action: 'Take a photo with the connected camera' },
  { label: 'Fly Drone', icon: Plane, action: 'Fly the drone to 50m altitude' },
  { label: '3D Print', icon: Printer, action: 'Start a 3D print job' },
  { label: 'Scan All', icon: Radar, action: 'Scan all devices and report their status' },
  { label: 'Workflow', icon: Workflow, action: 'Scan room with drone and 3D print it' },
]

export function ChatPanel() {
  const { chatMessages, addChatMessage, updateChatMessage, addActivity } = useHardwareStore()
  const [input, setInput] = useState('')
  const [isSending, setIsSending] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [chatMessages])

  const sendMessage = async (message: string) => {
    if (!message.trim() || isSending) return

    const userMsg = {
      id: crypto.randomUUID(),
      role: 'user' as const,
      content: message.trim(),
      timestamp: new Date().toISOString(),
    }
    addChatMessage(userMsg)
    setInput('')
    setIsSending(true)

    const aiMsgId = crypto.randomUUID()
    const aiMsg = {
      id: aiMsgId,
      role: 'assistant' as const,
      content: '',
      timestamp: new Date().toISOString(),
    }
    addChatMessage(aiMsg)

    addActivity({
      id: crypto.randomUUID(),
      level: 'info',
      category: 'system',
      message: `AI processing: "${message.trim().slice(0, 40)}${message.length > 40 ? '...' : ''}"`,
      timestamp: new Date().toISOString(),
    })

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: message.trim() }),
      })

      if (res.ok) {
        const json = await res.json()
        const data = json.data || json
        const responseText = data.response || data.message || 'Action completed successfully.'
        const brainResponse = data.brainResponse
        const executionResult = data.executionResult

        updateChatMessage(aiMsgId, {
          content: responseText,
          toolCalls: brainResponse?.action ? brainResponse : (brainResponse?.steps ? brainResponse : undefined),
          toolResults: executionResult || undefined,
        })

        addActivity({
          id: crypto.randomUUID(),
          level: 'info',
          category: 'system',
          message: 'AI responded successfully',
          timestamp: new Date().toISOString(),
        })

        // If workflow was created, add workflow activity
        if (data.workflowId) {
          addActivity({
            id: crypto.randomUUID(),
            level: 'info',
            category: 'workflow',
            message: `Workflow created: ${data.workflowId}`,
            timestamp: new Date().toISOString(),
          })
        }
      } else {
        updateChatMessage(aiMsgId, {
          content: 'I encountered an error processing your request. Please check that the backend services are running and try again.',
        })
        addActivity({
          id: crypto.randomUUID(),
          level: 'error',
          category: 'system',
          message: 'AI chat request failed',
          timestamp: new Date().toISOString(),
        })
      }
    } catch {
      updateChatMessage(aiMsgId, {
        content: 'Unable to reach the AI service. Please ensure the backend is running.',
      })
      addActivity({
        id: crypto.randomUUID(),
        level: 'error',
        category: 'system',
        message: 'AI chat network error',
        timestamp: new Date().toISOString(),
      })
    } finally {
      setIsSending(false)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    sendMessage(input)
  }

  const handleQuickAction = (action: string) => {
    sendMessage(action)
  }

  // Render tool calls inline
  const renderToolCalls = (toolCalls: unknown) => {
    if (!toolCalls || typeof toolCalls !== 'object') return null
    const tc = toolCalls as Record<string, unknown>

    // Single action
    if (tc.action && tc.device) {
      return (
        <div className="mt-2 pt-2 border-t border-slate-700/40">
          <div className="flex items-center gap-1.5 mb-1">
            <Wrench className="w-3 h-3 text-emerald-400" />
            <span className="text-[10px] font-medium text-emerald-400">Device Action</span>
          </div>
          <div className="bg-slate-800/50 rounded-md p-2 text-[10px]">
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="border-emerald-500/30 text-emerald-400 text-[10px] px-1.5 py-0 h-4">
                {String(tc.action)}
              </Badge>
              <span className="text-slate-500">→</span>
              <span className="text-slate-400">{String(tc.device)}</span>
            </div>
            {tc.params && (
              <pre className="mt-1 text-slate-500 font-mono">{JSON.stringify(tc.params, null, 2)}</pre>
            )}
          </div>
        </div>
      )
    }

    // Workflow steps
    if (tc.steps && Array.isArray(tc.steps)) {
      return (
        <div className="mt-2 pt-2 border-t border-slate-700/40">
          <div className="flex items-center gap-1.5 mb-1.5">
            <Zap className="w-3 h-3 text-amber-400" />
            <span className="text-[10px] font-medium text-amber-400">Workflow ({String(tc.steps.length)} steps)</span>
          </div>
          <div className="space-y-1">
            {(tc.steps as Record<string, unknown>[]).map((step, i) => (
              <div key={i} className="flex items-center gap-1.5 bg-slate-800/50 rounded-md px-2 py-1.5 text-[10px]">
                <ChevronRight className="w-3 h-3 text-amber-400" />
                <span className="text-slate-300">{String(step.name || step.action || `Step ${i + 1}`)}</span>
                <span className="text-slate-500 ml-auto">{String(step.device || '')}</span>
              </div>
            ))}
          </div>
        </div>
      )
    }

    return null
  }

  // Render tool results inline
  const renderToolResults = (toolResults: unknown) => {
    if (!toolResults || typeof toolResults !== 'object') return null
    const tr = toolResults as Record<string, unknown>

    if (tr.workflowId) {
      return (
        <div className="mt-1.5 bg-emerald-500/10 border border-emerald-500/20 rounded-md px-2 py-1.5 text-[10px]">
          <span className="text-emerald-400">✓ Workflow completed: {String(tr.stepsCompleted || 0)}/{String(tr.totalSteps || 0)} steps</span>
        </div>
      )
    }

    return null
  }

  return (
    <div className="flex flex-col h-full bg-[#0f172a]/80 border border-slate-700/40 rounded-xl backdrop-blur overflow-hidden">
      {/* Chat Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-700/40">
        <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-500/15 border border-emerald-500/25">
          <Brain className="w-4 h-4 text-emerald-400" />
        </div>
        <div className="flex-1">
          <h3 className="text-sm font-semibold text-white">AI Assistant</h3>
          <div className="flex items-center gap-1.5">
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-[10px] text-emerald-400">Ready</span>
          </div>
        </div>
        <Badge variant="outline" className="border-slate-700/50 text-slate-500 text-[10px]">
          GPT-4
        </Badge>
      </div>

      {/* Messages */}
      <ScrollArea className="flex-1" ref={scrollRef}>
        <div className="py-4 px-4 space-y-4">
          <AnimatePresence initial={false}>
            {chatMessages.map((msg) => (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2 }}
                className={`flex gap-2 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}
              >
                {/* Avatar */}
                <div
                  className={`flex-shrink-0 w-7 h-7 rounded-full flex items-center justify-center ${
                    msg.role === 'user'
                      ? 'bg-slate-700/80'
                      : 'bg-emerald-500/15 border border-emerald-500/25'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <User className="w-3.5 h-3.5 text-slate-300" />
                  ) : (
                    <Bot className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                </div>

                {/* Message Bubble */}
                <div
                  className={`max-w-[80%] rounded-xl px-3.5 py-2.5 ${
                    msg.role === 'user'
                      ? 'bg-slate-700/80 text-white'
                      : 'bg-[#0a0f1e]/80 border border-slate-700/30 text-slate-200'
                  }`}
                >
                  {!msg.content ? (
                    <div className="flex items-center gap-2">
                      <span className="typing-dot-1 w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      <span className="typing-dot-2 w-1.5 h-1.5 rounded-full bg-emerald-400" />
                      <span className="typing-dot-3 w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    </div>
                  ) : (
                    <>
                      <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                      {msg.toolCalls && renderToolCalls(msg.toolCalls)}
                      {msg.toolResults && renderToolResults(msg.toolResults)}
                    </>
                  )}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </ScrollArea>

      {/* Quick Actions */}
      <div className="px-4 py-2 border-t border-slate-700/30">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
          {quickActions.map((qa) => (
            <Button
              key={qa.label}
              size="sm"
              variant="ghost"
              className="h-7 text-[10px] gap-1 text-slate-400 hover:text-emerald-400 hover:bg-emerald-500/10 px-2 flex-shrink-0"
              onClick={() => handleQuickAction(qa.action)}
              disabled={isSending}
            >
              <qa.icon className="w-3 h-3" />
              {qa.label}
            </Button>
          ))}
        </div>
      </div>

      {/* Input Area */}
      <form onSubmit={handleSubmit} className="px-4 py-3 border-t border-slate-700/40">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-9 w-9 text-slate-500 hover:text-slate-300 flex-shrink-0"
            title="Voice input (not available)"
          >
            <Mic className="w-4 h-4" />
          </Button>
          <Input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask AI to control hardware..."
            className="h-9 bg-slate-800/40 border-slate-700/30 text-white placeholder:text-slate-600 text-sm focus-visible:ring-emerald-500/30"
            disabled={isSending}
          />
          <Button
            type="submit"
            size="icon"
            disabled={!input.trim() || isSending}
            className="h-9 w-9 bg-emerald-600 hover:bg-emerald-500 text-white flex-shrink-0"
          >
            {isSending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Send className="w-4 h-4" />
            )}
          </Button>
        </div>
      </form>
    </div>
  )
}
