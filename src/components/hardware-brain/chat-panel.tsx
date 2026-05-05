'use client'

import { useRef, useEffect, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Send, Brain, Camera, Joystick, Printer, Radar, Loader2, Bot, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Badge } from '@/components/ui/badge'
import { useHardwareStore } from '@/store/hardware-store'

const quickActions = [
  { label: 'Take Photo', icon: Camera, action: 'Take a photo with the connected camera' },
  { label: 'Fly Drone', icon: Joystick, action: 'Fly the drone to 50m altitude' },
  { label: '3D Print', icon: Printer, action: 'Start a 3D print job' },
  { label: 'Scan All', icon: Radar, action: 'Scan all devices and report their status' },
]

export function ChatPanel() {
  const { chatMessages, addChatMessage, updateChatMessage, addActivity } = useHardwareStore()
  const [input, setInput] = useState('')
  const [isSending, setIsSending] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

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
      isLoading: true,
    }
    addChatMessage(aiMsg)

    addActivity({
      id: crypto.randomUUID(),
      type: 'pending',
      message: `AI processing: "${message.trim().slice(0, 40)}..."`,
      timestamp: new Date().toISOString(),
      action: 'chat',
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
        const actions = data.actions || []
        updateChatMessage(aiMsgId, {
          content: responseText,
          isLoading: false,
          deviceAction: actions.length > 0 ? {
            type: actions.map((a: Record<string, unknown>) => a.action).join(', '),
            deviceId: actions[0]?.device as string | undefined,
            result: actions.map((a: Record<string, unknown>) => 
              a.success ? `✓ ${a.action}` : `✗ ${a.action}: ${a.error || 'failed'}`
            ).join('\n'),
          } : undefined,
        })
        addActivity({
          id: crypto.randomUUID(),
          type: 'success',
          message: 'AI responded successfully',
          timestamp: new Date().toISOString(),
          action: 'chat',
        })
      } else {
        updateChatMessage(aiMsgId, {
          content: 'I encountered an error processing your request. Please check that the backend services are running and try again.',
          isLoading: false,
        })
        addActivity({
          id: crypto.randomUUID(),
          type: 'failed',
          message: 'AI chat request failed',
          timestamp: new Date().toISOString(),
          action: 'chat',
        })
      }
    } catch {
      updateChatMessage(aiMsgId, {
        content: 'Unable to reach the AI service. Please ensure the backend is running.',
        isLoading: false,
      })
      addActivity({
        id: crypto.randomUUID(),
        type: 'failed',
        message: 'AI chat network error',
        timestamp: new Date().toISOString(),
        action: 'chat',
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

  return (
    <div className="flex flex-col h-full bg-slate-900/80 border border-slate-700/50 rounded-xl backdrop-blur overflow-hidden">
      {/* Chat Header */}
      <div className="flex items-center gap-3 px-4 py-3 border-b border-slate-700/50">
        <div className="flex items-center justify-center w-8 h-8 rounded-lg bg-emerald-500/20">
          <Brain className="w-4 h-4 text-emerald-400" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-white">AI Assistant</h3>
          <div className="flex items-center gap-1.5">
            <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-[10px] text-emerald-400">Ready</span>
          </div>
        </div>
      </div>

      {/* Messages */}
      <ScrollArea className="flex-1 px-4" ref={scrollRef}>
        <div className="py-4 space-y-4">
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
                      ? 'bg-slate-700'
                      : 'bg-emerald-500/20 border border-emerald-500/30'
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
                      ? 'bg-slate-700 text-white'
                      : 'bg-slate-800/80 border border-slate-700/30 text-slate-200'
                  }`}
                >
                  {msg.isLoading ? (
                    <div className="flex items-center gap-2">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                      <span className="text-xs text-slate-400">Thinking...</span>
                    </div>
                  ) : (
                    <>
                      <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                      {msg.deviceAction && (
                        <div className="mt-2 pt-2 border-t border-slate-700/50">
                          <Badge
                            variant="outline"
                            className="border-emerald-500/30 bg-emerald-500/10 text-emerald-400 text-[10px]"
                          >
                            Device Action: {msg.deviceAction.type}
                          </Badge>
                          {msg.deviceAction.result && (
                            <p className="text-[10px] text-slate-500 mt-1">
                              Result: {msg.deviceAction.result}
                            </p>
                          )}
                        </div>
                      )}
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
      <form onSubmit={handleSubmit} className="px-4 py-3 border-t border-slate-700/50">
        <div className="flex items-center gap-2">
          <Input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask AI to control hardware..."
            className="h-9 bg-slate-800/50 border-slate-700/30 text-white placeholder:text-slate-600 text-sm focus-visible:ring-emerald-500/30"
            disabled={isSending}
          />
          <Button
            type="submit"
            size="icon"
            disabled={!input.trim() || isSending}
            className="h-9 w-9 bg-emerald-600 hover:bg-emerald-500 text-white flex-shrink-0"
          >
            <Send className="w-4 h-4" />
          </Button>
        </div>
      </form>
    </div>
  )
}
