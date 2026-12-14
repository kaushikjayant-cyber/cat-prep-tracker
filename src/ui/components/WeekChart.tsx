import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

export interface WeekChartPoint {
  label: string
  score: number
  best: boolean
}

export function WeekChart({ data }: { data: WeekChartPoint[] }) {
  return (
    <div role="img" aria-label="Weekly score history">
      <ResponsiveContainer width="100%" height={220}>
        <BarChart data={data}>
          <XAxis dataKey="label" fontSize={11} />
          <YAxis domain={[0, 120]} fontSize={11} width={30} />
          <Tooltip />
          <Bar dataKey="score" name="Score" radius={[4, 4, 0, 0]}>
            {data.map((d) => (
              <Cell key={d.label} fill={d.best ? '#059669' : '#6366f1'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}
