# ESG Data Visualization with Azure OpenAI

An intelligent ESG (Environmental, Social, Governance) data visualization tool that transforms natural language queries into interactive Highcharts using Azure OpenAI.

## 🚀 Features

- **Natural Language Queries**: Ask questions in plain English like "Show me emissions by company"
- **AI-Powered Chart Generation**: Azure OpenAI interprets queries and generates appropriate visualizations
- **Interactive Charts**: Built with Highcharts for professional, responsive data visualization
- **Execution Summary**: AI-generated insights and recommendations below each chart
- **Clickable Recommendations**: One-click follow-up queries for deeper analysis
- **ESG Focus**: Specialized for Environmental, Social, and Governance data analysis

## 📊 Supported Chart Types

- **Column & Bar Charts**: For comparisons and rankings
- **Line Charts**: For time series and trends
- **Pie Charts**: For distribution analysis
- **Area Charts**: For trend visualization
- **Scatter Plots**: For correlation analysis

## 🛠️ Technology Stack

- **Backend**: Node.js + Express
- **Frontend**: HTML5 + JavaScript + CSS3
- **Charts**: Highcharts.js
- **AI**: Azure OpenAI (GPT-4o-mini)
- **Data Processing**: Custom analytics engine
- **Validation**: Zod schema validation

## 📦 Installation

1. **Clone the repository**:
```bash
git clone https://github.com/YOUR_ORG/esg-data-visualization.git
cd esg-data-visualization
```

2. **Install dependencies**:
```bash
npm install
```

3. **Configure environment**:
```bash
cp .env.example .env
```
Edit `.env` with your Azure OpenAI credentials:
```env
AZURE_OPENAI_ENDPOINT=https://your-resource.openai.azure.com/openai/
AZURE_OPENAI_KEY=your-api-key
AZURE_OPENAI_DEPLOYMENT=your-deployment-name
AZURE_OPENAI_API_VERSION=2024-08-01-preview
```

4. **Start the application**:
```bash
npm start
```

5. **Open your browser**: Navigate to `http://localhost:3000`

## 🎯 Usage Examples

Try these natural language queries:

- `"Show me a pie chart of processed statuses"`
- `"Display total emissions by company as a bar chart"`
- `"Show emissions over time grouped by emission type"`
- `"Compare Scope 1, 2, and 3 emissions by company"`
- `"Show average emissions per metric by company"`

## 🏗️ Project Structure

```
├── index.js              # Main Express server
├── engine.js             # Data processing engine
├── schema.js             # Zod validation schemas
├── summary.js            # AI insights generation
├── index.html            # Frontend interface
├── fake_data.json        # Sample ESG data
├── package.json          # Dependencies
├── .env.example          # Environment template
└── README.md             # Documentation
```

## 🔧 Configuration

### Environment Variables

| Variable | Description | Example |
|----------|-------------|---------|
| `AZURE_OPENAI_ENDPOINT` | Your Azure OpenAI endpoint URL | `https://your-resource.openai.azure.com/openai/` |
| `AZURE_OPENAI_KEY` | Your Azure OpenAI API key | `your-32-char-api-key` |
| `AZURE_OPENAI_DEPLOYMENT` | Your model deployment name | `gpt-4o-mini` |
| `AZURE_OPENAI_API_VERSION` | API version | `2024-08-01-preview` |
| `PORT` | Server port (optional) | `3000` |

### Data Schema

The application works with ESG run data containing:
- **Run metadata**: name, dates, people, status
- **ESG metrics**: emissions, companies, scope types
- **Processing info**: certification status, processing status

## 🎨 Features Deep Dive

### 🧠 AI-Powered Query Processing
- Natural language understanding
- Automatic chart type selection
- Smart data grouping and filtering
- Context-aware recommendations

### 📈 Executive Summary
- **Query Analysis**: Interpretation and rationale
- **Key Insights**: AI-generated business findings  
- **Statistics**: Data volume, ranges, distributions
- **Recommendations**: Clickable follow-up queries

### 🎯 Interactive Experience
- Responsive design for all devices
- Collapsible summary sections
- One-click query execution
- Visual feedback and hover effects

## 🚀 Deployment

### Local Development
```bash
npm start
```

### Production Deployment
1. Set production environment variables
2. Configure reverse proxy (nginx/Apache)
3. Use process manager (PM2)
```bash
npm install -g pm2
pm2 start index.js --name "esg-viz"
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📝 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙋‍♂️ Support

For questions and support:
- Open an issue on GitHub
- Review the [troubleshooting guide](docs/troubleshooting.md)
- Check the [API documentation](docs/api.md)

## 🔗 Related Links

- [Azure OpenAI Documentation](https://docs.microsoft.com/en-us/azure/cognitive-services/openai/)
- [Highcharts Documentation](https://www.highcharts.com/docs)
- [ESG Reporting Standards](https://www.globalreporting.org/standards/)

---

Built with ❤️ using Azure OpenAI and Highcharts
